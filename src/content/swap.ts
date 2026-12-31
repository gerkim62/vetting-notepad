/**
 * The only part that clicks in View 360. It does one thing at a time, and only when the notepad asks for it after the
 * agent clicked Swap: open the SIM Swap pop-up, click its Proceed, tick an answer, fill in the form or send it. After
 * a swap that is done it also closes the result and opens View 360's Home, when the agent clicks Home. That button is
 * in the notepad, and this adds one beside Close as well.
 * Before each one it checks that the same customer is still open and that the pop-up is still on the same screen.
 */
import {
  V360_SWAP_DO, V360_SWAP_HOME, V360_SWAP_PAGE, findAnswer, findPopup, findProceed, findTab, findTile, isBarred, isUsable, nine, readSwapPage, sameText,
  type SwapCommand, type SwapPage, type SwapReply
} from '../lib/swap-page.js';
import { verdict } from '../lib/view360.js';
import { setLikeTyping } from './swap-number.js';

/** Changes come in bursts, so the pop-up is read once they pause. */
const LOOK_MS = 60;
/** How long a button or an answer may take to appear or to become clickable. */
const WAIT_MS = 6000;
const STEP_MS = 50;
const MIN_SERIAL = 12;
const HOME = '/home';
const HOME_ID = 'vpad-go-home';
/** Longer than View 360 took to open Home. After that the page is loaded instead, as when its address is typed. */
const HOME_MS = 3000;

/** What the last screens showed. They are gone from later ones, but still count for this swap. */
let caller = '';
let barredLine = '';
/** Forms that were sent. Each is sent once, whatever happens. */
const sentForms = new WeakSet<Element>();
/** What was last put in the comments, and the serial number in it. Anything else there is the agent's own text. */
let written: { comments: string; serial: string } | null = null;

function look(): SwapPage {
  const page = readSwapPage(document);
  if (page.step === 'calling') caller = page.caller;
  else if (page.step === 'none') { caller = ''; written = null; }
  page.caller = caller;
  const barred = isBarred(document);
  if (barred) barredLine = page.line;
  else if (barred === false) barredLine = '';
  // The status is not on every page of a customer.
  else if (page.line && page.line === barredLine) page.barred = true;
  return page;
}

let told = '';
let timer: ReturnType<typeof setTimeout> | undefined;

async function tell(): Promise<void> {
  watchPopup();
  const page = look();
  ensureHome(page);
  const now = JSON.stringify(page);
  if (now === told) return;
  told = now;
  try {
    await chrome.runtime.sendMessage({ type: V360_SWAP_PAGE, page });
  } catch {
    // No notepad window is open. It asks again when it opens.
  }
}

export function lookAtSwap(): void {
  timer ??= setTimeout(() => { timer = undefined; void tell(); }, LOOK_MS);
}
export function forgetToldSwap(): void { told = ''; }

/** Buttons that turn on or off change only an attribute, which is not watched on the rest of the page. */
const popupObserver = new MutationObserver(lookAtSwap);
let watched: Element | null = null;
function watchPopup(): void {
  const popup = findPopup(document);
  if (popup === watched) return;
  popupObserver.disconnect();
  watched = popup;
  if (popup) popupObserver.observe(popup, { subtree: true, attributes: true, attributeFilter: ['disabled', 'aria-disabled', 'class', 'data-testid'] });
}
document.addEventListener('input', e => {
  if (e.target instanceof Element && e.target.closest('[role="dialog"]')) lookAtSwap();
}, true);

const pause = (ms: number): Promise<void> => new Promise(resolve => { setTimeout(resolve, ms); });
async function until<T>(find: () => T | null | undefined | false, ms = WAIT_MS): Promise<T | null> {
  for (const end = Date.now() + ms; ;) {
    const found = find();
    if (found) return found;
    if (Date.now() >= end) return null;
    await pause(STEP_MS);
  }
}

/** The pop-up, as long as nothing changed since the notepad last looked. */
function popupFor(c: SwapCommand): HTMLElement | null {
  const page = look();
  return page.line !== '' && page.line === c.line && page.step === c.step ? findPopup(document) : null;
}

/** Waits until Proceed can be clicked, then checks once more and clicks it. */
async function clickProceed(c: SwapCommand, isRight: (popup: HTMLElement) => boolean): Promise<boolean> {
  await until(() => {
    const popup = popupFor(c);
    const next = popup && findProceed(popup);
    return !popup || (next && isUsable(next));
  });
  const popup = popupFor(c);
  const next = popup && findProceed(popup);
  if (!popup || !next || !isUsable(next) || !isRight(popup)) return false;
  next.click();
  return true;
}

function fillForm(popup: HTMLElement, serial: string, comments: string): boolean {
  const serialBox = popup.querySelector<HTMLInputElement>('input[name="imsiSerial"]');
  const text = popup.querySelector<HTMLTextAreaElement>('textarea[name="comments"]');
  if (!serialBox || !text || sentForms.has(serialBox)) return false;
  const last = written;
  if (serialBox.value !== serial) setLikeTyping(serialBox, serial);
  const isOurs = text.value.trim() === '' || (last !== null && sameText(text.value, last.comments));
  // A few digits could be found anywhere in their text, so it waits for most of the new serial number.
  const isLong = serial.length >= MIN_SERIAL;
  const next = isOurs ? comments : last?.serial && isLong ? text.value.replaceAll(last.serial, serial) : text.value;
  if (!sameText(text.value, next)) setLikeTyping(text, next);
  written = { comments: isOurs ? text.value : last?.comments ?? '', serial: isLong ? serial : last?.serial ?? '' };
  return true;
}

const findClose = (popup: Element): HTMLButtonElement | undefined =>
  [...popup.querySelectorAll('button')].find(b => /^close$/i.test(b.textContent?.trim() ?? ''));

/** Puts Home beside Close once a swap is done, and looks like it. Safe to repeat: it restores what a redraw removed. */
function ensureHome(page: SwapPage): void {
  const old = document.getElementById(HOME_ID);
  const popup = page.swapped ? findPopup(document) : null;
  const close = popup && findClose(popup);
  if (old && old.previousElementSibling === close) return;
  old?.remove();
  if (!close) return;
  const home = document.createElement('button');
  home.id = HOME_ID;
  home.type = 'button';
  home.textContent = 'Home';
  // Without the classes for a button that is focused or turned off.
  home.className = [...close.classList].filter(c => !c.startsWith('Mui-')).join(' ');
  home.style.marginLeft = '8px';
  home.addEventListener('click', () => {
    home.disabled = true;
    // No answer means that no notepad window is open.
    void chrome.runtime.sendMessage({ type: V360_SWAP_HOME }).catch(() => null);
    void doInSwap({ type: V360_SWAP_DO, line: page.line, step: 'result', do: 'home' }).then(reply => { home.disabled = reply.ok; });
  });
  close.after(home);
  // A Close as wide as the window leaves no room beside it.
  if (home.offsetTop > close.offsetTop) home.style.margin = '8px 0 0';
}

/** Opens Home. The only window it closes is the one with the result of a swap. */
async function goHome(c: SwapCommand): Promise<boolean> {
  const page = look();
  if (page.line !== c.line) return false;
  const popup = findPopup(document);
  if (popup) {
    const close = page.step === 'result' && findClose(popup);
    if (!close) return false;
    close.click();
    if (!await until(() => !findPopup(document))) return false;
  }
  document.dispatchEvent(new Event('vpad-go-home'));
  if (!await until(() => location.pathname === HOME, HOME_MS)) location.assign(HOME);
  return true;
}

async function run(c: SwapCommand): Promise<boolean> {
  if (c.do === 'home') return goHome(c);
  if (c.do === 'open') {
    if (look().line !== c.line || findPopup(document)) return false;
    const tile = findTile(document);
    if (!tile) return false;
    tile.click();
    return true;
  }
  const popup = popupFor(c);
  if (!popup) return false;
  switch (c.do) {
    case 'proceed': {
      // The form is only ever sent by 'send'.
      if (c.step === 'form') return false;
      const want = c.caller;
      if (c.step !== 'calling') return clickProceed(c, () => true);
      const numberBox = (p: Element) => p.querySelector<HTMLInputElement>('input[name="calling_number"]');
      const box = numberBox(popup);
      if (!box || !want) return false;
      if (nine(box.value) !== want) setLikeTyping(box, want);
      return clickProceed(c, p => nine(numberBox(p)?.value ?? '') === want);
    }
    case 'show': {
      const tab = findTab(popup, c.tab);
      tab?.click();
      return !!tab;
    }
    case 'tick': {
      const row = () => { const p = popupFor(c); return p && findAnswer(p, c.key); };
      if (!row()) {
        const tab = findTab(popup, c.tab);
        if (!tab) return false;
        tab.click();
      }
      const answer = await until(row);
      if (!answer) return false;
      // The date may be the one of the line, which is another answer than the one of M-PESA.
      if (c.key.endsWith('RegDate') && verdict(c.key, c.said, { values: [answer.value], complete: true, available: true }, true) !== 'passed') return false;
      if (!answer.ticked) answer.button.click();
      return await until(() => row()?.ticked) === true;
    }
    case 'fill': return fillForm(popup, c.serial, c.comments);
    case 'send': {
      const serialBox = (p: Element) => p.querySelector<HTMLInputElement>('input[name="imsiSerial"]');
      return clickProceed(c, p => {
        const box = serialBox(p);
        if (!box || sentForms.has(box) || box.value !== c.serial || caller !== c.caller) return false;
        sentForms.add(box);
        return true;
      });
    }
  }
}

let busy = Promise.resolve(false);
/** One at a time, in the order they were asked for. */
export async function doInSwap(c: SwapCommand): Promise<SwapReply> {
  busy = busy.then(() => run(c), () => run(c));
  const ok = await busy;
  // The page has drawn the outcome by the next turn.
  await pause(0);
  return { ok, page: look() };
}
