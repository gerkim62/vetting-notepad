import {
  V360_LINK, V360_UNDO, V360_UNDO_OVER, V360_UPDATE, findBioCard, isMessageOf, mergeRefs, readView360,
  type V360Message, type V360Snapshot
} from '../lib/view360.js';
import { CALLER_INPUT_ID, CALL_ATTR, V360_ASK_NUMBER, V360_CALLER, V360_HELLO, V360_SHOWN, callerNumber, readCaller, type NumberQuestion, type PageReport } from '../lib/caller.js';
import { fillCallingNumber } from './swap-number.js';
import { doInSwap, forgetToldSwap, lookAtSwap } from './swap.js';
import { isSwapCommand } from '../lib/swap-page.js';
import { startHomeButton } from './home-button.js';

/**
 * Adds "Send to Notepad" to the Bio Card. After a click, details that appear on the other pages of the same
 * customer follow on their own, and for a few seconds an Undo sits beside the button. It also tells the notepad when a call starts or ends, and when another customer is
 * opened. It reads what is on screen and requests nothing. On its own it writes one thing: the calling number, into
 * the empty box of the SIM Swap pop-up (see swap-number.ts). It clicks only in that pop-up and on its tile, and only
 * after the agent clicked Swap in the notepad (see swap.ts).
 */
const BUTTON_ID = 'vpad-send-to-notepad';
const BOX_ID = 'vpad-send-box';
const UNDO_ID = 'vpad-undo-send';
const STYLE_ID = 'vpad-send-to-notepad-style';

const LABELS = {
  idle: 'Send to Notepad',
  sent: 'Sent',
  loading: 'Still loading…',
  closed: 'Open notepad'
} as const;
type ButtonState = keyof typeof LABELS;

const TICK = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';

// The width is fixed so that nothing on the card moves when the label changes.
const CSS = `
#${BOX_ID}{position:relative;display:inline-flex;align-self:flex-start;flex:none}
#${UNDO_ID}{position:absolute;z-index:1;left:calc(100% + 4px);top:-1px;height:24px;margin:0;padding:0 8px;border:0;border-radius:6px;background:none;color:#2b8a28;font-family:inherit;font-weight:500;font-size:12px;line-height:1;white-space:nowrap;cursor:pointer;opacity:0;visibility:hidden;transform:translateX(-4px);transition:opacity .2s,transform .2s cubic-bezier(.2,.8,.2,1),visibility 0s .2s}
#${UNDO_ID}.on{opacity:1;visibility:visible;transform:none;transition-delay:0s}
#${UNDO_ID}.below{left:-8px;top:100%;background:#fff}
#${UNDO_ID}:hover{text-decoration:underline;text-underline-offset:3px}
#${UNDO_ID}:active{opacity:.5}
#${BUTTON_ID}{box-sizing:border-box;position:relative;overflow:hidden;width:110px;height:22px;margin:0;padding:0 8px;font-family:inherit;font-weight:600;font-size:12px;line-height:1;border:1px solid #bfe3c0;border-radius:6px;background:#eef8ee;color:#2b8a28;display:inline-flex;align-items:center;justify-content:center;flex:none;white-space:nowrap;cursor:pointer;transition:background .28s,border-color .28s,color .2s,transform .12s}
#${BUTTON_ID}:active{transform:scale(.96)}
#${BUTTON_ID}[data-state=sent]{background:#2b8a28;border-color:#2b8a28;color:#fff}
#${BUTTON_ID}[data-state=loading],#${BUTTON_ID}[data-state=closed]{background:#fff6e5;border-color:#f2cf8c;color:#8a5a00}
#${BUTTON_ID} span{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;gap:4px}
#${BUTTON_ID} .in{animation:vpad-in .28s cubic-bezier(.2,.8,.2,1)}
#${BUTTON_ID} .out{animation:vpad-out .2s ease-in forwards}
#${BUTTON_ID} .in path{stroke-dasharray:22;animation:vpad-tick .28s ease-out .16s backwards}
@keyframes vpad-in{from{opacity:0;transform:translateY(9px)}}
@keyframes vpad-out{to{opacity:0;transform:translateY(-9px)}}
@keyframes vpad-tick{from{stroke-dashoffset:22}to{stroke-dashoffset:0}}
@media (prefers-reduced-motion:reduce){#${UNDO_ID},#${BUTTON_ID},#${BUTTON_ID} *{animation:none!important;transition:none!important}#${BUTTON_ID}:active{transform:none}#${BUTTON_ID} .out{display:none}}
`;

let seen: V360Snapshot | null = null;
let linkedMsisdn = '';
let lastSent = '';
let quietTimer: ReturnType<typeof setTimeout> | undefined;
let state: ButtonState = 'idle';
let labelTimer: ReturnType<typeof setTimeout> | undefined;
const UNDO_MS = 8000;
/** After the mouse or the keyboard has left it. */
const UNDO_LEFT_MS = 3000;
let undoOn = false;
let undoTimer: ReturnType<typeof setTimeout> | undefined;
/** The customer that the notepad followed before the last Send. */
let linkedBefore = '';

function collect(): V360Snapshot | null {
  const now = readView360(document);
  if (now && seen?.msisdn === now.msisdn) now.refs = mergeRefs(seen.refs, now.refs);
  seen = now;
  return now;
}

async function send(message: V360Message | PageReport | { type: typeof V360_UNDO }): Promise<boolean> {
  try {
    const reply: unknown = await chrome.runtime.sendMessage(message);
    return !!reply && typeof reply === 'object' && 'ok' in reply && reply.ok === true;
  } catch {
    // No notepad window is open, or the extension was reloaded.
    return false;
  }
}

function makeLabel(): HTMLSpanElement {
  const label = document.createElement('span');
  if (state === 'sent') label.innerHTML = TICK;
  label.append(LABELS[state]);
  return label;
}

function setState(next: ButtonState): void {
  if (next === state) return;
  state = next;
  // Looked up each time, because View 360 may have redrawn the card since the click.
  const btn = document.getElementById(BUTTON_ID);
  if (!btn) return;
  btn.dataset.state = state;
  btn.querySelectorAll('.out').forEach(old => old.remove());
  const old = btn.querySelector('span');
  if (old) {
    old.className = 'out';
    old.setAttribute('aria-hidden', 'true');
    old.addEventListener('animationend', () => old.remove(), { once: true });
  }
  const label = makeLabel();
  label.className = 'in';
  btn.append(label);
}

function flash(next: ButtonState): void {
  setState(next);
  clearTimeout(labelTimer);
  labelTimer = setTimeout(() => setState('idle'), 2500);
}

async function onClick(): Promise<void> {
  const snapshot = collect();
  if (!snapshot?.refs.fullName || !snapshot.refs.idNumber) {
    flash('loading');
    return;
  }
  if (!undoOn) linkedBefore = linkedMsisdn;
  const ok = await send({ type: V360_LINK, snapshot });
  linkedMsisdn = ok ? snapshot.msisdn : '';
  lastSent = ok ? JSON.stringify(snapshot) : '';
  flash(ok ? 'sent' : 'closed');
  if (ok) showUndo(UNDO_MS);
  else hideUndo();
}

function hideUndo(): void {
  undoOn = false;
  clearTimeout(undoTimer);
  document.getElementById(UNDO_ID)?.classList.remove('on');
}

function showUndo(ms: number): void {
  undoOn = true;
  clearTimeout(undoTimer);
  undoTimer = setTimeout(hideUndo, ms);
  const undo = document.getElementById(UNDO_ID);
  if (!undo) return;
  undo.classList.remove('below');
  // On a narrow card there is no room beside the button.
  const at = undo.getBoundingClientRect(), next = findViewAll()?.getBoundingClientRect();
  undo.classList.toggle('below', !!next && at.right > next.left && at.left < next.right && at.bottom > next.top && at.top < next.bottom);
  undo.classList.add('on');
}

async function onUndo(): Promise<void> {
  if (!undoOn) return;
  hideUndo();
  clearTimeout(labelTimer);
  setState('idle');
  // Details that turn up from now on must not fill the notepad again.
  linkedMsisdn = linkedBefore;
  lastSent = '';
  await send({ type: V360_UNDO });
}

function makeUndo(): HTMLButtonElement {
  const undo = document.createElement('button');
  undo.id = UNDO_ID;
  undo.type = 'button';
  undo.title = 'Put the notepad back as it was';
  undo.textContent = 'Undo';
  undo.classList.toggle('on', undoOn);
  undo.addEventListener('click', () => { void onUndo(); });
  const stay = (): void => clearTimeout(undoTimer);
  const leave = (): void => { if (undoOn) showUndo(UNDO_LEFT_MS); };
  undo.addEventListener('pointerenter', stay);
  undo.addEventListener('focus', stay);
  undo.addEventListener('pointerleave', leave);
  undo.addEventListener('blur', leave);
  return undo;
}

function makeButton(): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.id = BUTTON_ID;
  btn.type = 'button';
  btn.title = 'Send name, ID number and year of birth to the Vetting Notepad';
  btn.dataset.state = state;
  btn.append(makeLabel());
  btn.addEventListener('click', () => { void onClick(); });
  return btn;
}

function findViewAll(): HTMLButtonElement | undefined {
  return [...findBioCard(document)?.querySelectorAll('button') ?? []].find(b => b.textContent?.trim() === 'View All');
}

/** Puts the button under the "Bio Card" title. Safe to repeat: it restores whatever a redraw removed. */
function ensureButton(): void {
  const viewAll = findViewAll();
  const row = viewAll?.parentElement;
  if (!row) return;
  if (!document.getElementById(STYLE_ID)) {
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.append(style);
  }
  const title = row.firstElementChild;
  // A title that is a bare text element stays untouched, since the reader finds the card by it.
  const inTitle = title instanceof HTMLElement && title !== viewAll && title.id !== BOX_ID && title.childElementCount > 0;
  const home = inTitle ? title : row;
  if (inTitle) {
    title.style.flexDirection = 'column';
    title.style.gap = '3px';
  }
  const old = document.getElementById(BOX_ID);
  if (old?.parentElement === home) return;
  old?.remove();
  const box = document.createElement('div');
  box.id = BOX_ID;
  box.append(makeButton(), makeUndo());
  home.append(box);
}

/** The ID number the notepad was last told about. */
let shownId = '';

async function reportShown(idNumber: string): Promise<void> {
  if (!idNumber || idNumber === shownId) return;
  shownId = idNumber;
  if (!await send({ type: V360_SHOWN, idNumber }) && shownId === idNumber) shownId = '';
}

/** What the notepad was last told about the call. null when it has not been told anything. */
let toldCaller: string | null = null;
let tellingCaller = false;
/** Something happened while the notepad was being told, so look again. */
let lookAgain = false;
const openedAt = Date.now();
/** After a reload the number takes a moment to come back, so an empty input does not mean the call ended yet. */
const SETTLE_MS = 5000;

/** The number on the line now, or else the one in the notepad when that is about this same customer. */
async function findCallingNumber(): Promise<string> {
  const live = readCaller(document.getElementById(CALLER_INPUT_ID))?.number;
  if (live) return live;
  const idShown = () => readView360(document)?.refs.idNumber?.values[0] ?? '';
  const idNumber = idShown();
  if (!idNumber) return '';
  try {
    const reply: unknown = await chrome.runtime.sendMessage({ type: V360_ASK_NUMBER, idNumber } satisfies NumberQuestion);
    const number = reply && typeof reply === 'object' && 'number' in reply ? callerNumber(reply.number) : '';
    return idShown() === idNumber ? number : '';
  } catch {
    // No notepad window is open.
    return '';
  }
}

async function tellCaller(): Promise<void> {
  const now = readCaller(document.getElementById(CALLER_INPUT_ID));
  if (!now) return;
  const key = `${now.number} ${now.call}`;
  if (key === toldCaller || (!now.number && toldCaller === null && Date.now() - openedAt < SETTLE_MS)) return;
  toldCaller = key;
  // With no notepad open this fails. The notepad asks again when it opens.
  if (!await send({ type: V360_CALLER, ...now })) toldCaller = null;
}

async function checkCaller(): Promise<void> {
  lookAgain = true;
  if (tellingCaller) return;
  tellingCaller = true;
  while (lookAgain) {
    lookAgain = false;
    await tellCaller();
  }
  tellingCaller = false;
}

/** Only the input itself is watched, because other inputs on the page change all the time. */
const callerObserver = new MutationObserver(() => { void checkCaller(); });
let callerBox: HTMLElement | null = null;

/** Follows the input when the page adds or replaces it. */
function watchCallerBox(): void {
  const box = document.getElementById(CALLER_INPUT_ID);
  if (box === callerBox) return;
  callerObserver.disconnect();
  callerBox = box;
  if (!box) return;
  callerObserver.observe(box, { attributes: true, attributeFilter: ['value', CALL_ATTR] });
  void checkCaller();
}

async function refresh(): Promise<void> {
  ensureButton();
  const snapshot = collect();
  await reportShown(snapshot?.refs.idNumber?.values[0] ?? '');
  if (snapshot && undoOn && snapshot.msisdn !== linkedMsisdn) hideUndo();
  if (!snapshot || snapshot.msisdn !== linkedMsisdn) {
    if (snapshot) linkedMsisdn = '';
    return;
  }
  const body = JSON.stringify(snapshot);
  if (body === lastSent) return;
  lastSent = body;
  if (!await send({ type: V360_UPDATE, snapshot })) linkedMsisdn = '';
}

new MutationObserver(records => {
  watchCallerBox();
  void fillCallingNumber(findCallingNumber);
  lookAtSwap();
  // Label changes are our own.
  const box = document.getElementById(BOX_ID);
  if (box && records.every(r => box.contains(r.target))) return;
  clearTimeout(quietTimer);
  quietTimer = setTimeout(() => { void refresh(); }, 500);
}).observe(document.documentElement, { childList: true, subtree: true, characterData: true });

chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id) return;
  if (isSwapCommand(message)) {
    void doInSwap(message).then(sendResponse);
    // The answer comes later.
    return true;
  }
  if (isMessageOf(message, V360_UNDO_OVER)) hideUndo();
  if (!isMessageOf(message, V360_HELLO)) return;
  forgetToldSwap();
  lookAtSwap();
  toldCaller = null;
  shownId = '';
  watchCallerBox();
  void checkCaller();
  void refresh();
  sendResponse({ ok: true });
});
watchCallerBox();
// A Home button of our own in View 360's header, visual only (see home-button.ts).
startHomeButton();
// Still empty by now: a call from before the reload has ended.
setTimeout(() => { void checkCaller(); }, SETTLE_MS);
void refresh();
