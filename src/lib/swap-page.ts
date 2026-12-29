/**
 * What View 360's SIM Swap pop-up shows, and the messages about it between the page and the notepad.
 * Nothing here clicks, stores or logs anything.
 */
import { hintText, toAmount } from './view360.js';

/** Page to notepad: what the pop-up shows now. */
export const V360_SWAP_PAGE = 'VPAD_V360_SWAP_PAGE';
/** Notepad to page: one thing to do in the pop-up. */
export const V360_SWAP_DO = 'VPAD_V360_SWAP_DO';
/** The agent clicked the Home button that VetPad adds to the result of a swap. */
export const V360_SWAP_HOME = 'VPAD_V360_SWAP_HOME';

/** 'none': no pop-up. 'other': one that is not known, which is left alone. */
export type SwapStep = 'none' | 'other' | 'calling' | 'callerChecks' | 'lineChecks' | 'answers' | 'form' | 'received' | 'result';

export type CheckKey = 'active' | 'tenure' | 'limit' | 'recent' | 'alert' | 'fraud' | 'golden' | 'prepaid' | 'regulated' | 'whitelist' | 'iprs' | 'roaming';
export interface SwapCheck { name: string; key: CheckKey | null; ok: boolean }
/** One answer that can be ticked. `key` is the same as in a field's `v360`. */
export interface SwapAnswer { key: string; value: string; ticked: boolean }

export interface SwapPage {
  /** The customer that is open, nine digits. */
  line: string;
  /** Barring is on for this line. */
  barred: boolean;
  step: SwapStep;
  /** It says that it is still working, such as "MSISDN Pre-checks in progress...". */
  busy: boolean;
  /** The button that goes on can be clicked. */
  ready: boolean;
  /** The calling number that was in the pop-up, nine digits. Kept after its own screen. */
  caller: string;
  checks: SwapCheck[];
  /** All results are there. */
  checked: boolean;
  /** View 360 itself says that everything passed. */
  allOk: boolean;
  /** 360's "Key Comment" above the checks, or ''. */
  comment: string;
  answers: SwapAnswer[];
  serial: string;
  /** View 360's own words on the last two screens. */
  says: string;
  /** Those words are the ones for a swap that went through. */
  swapped: boolean;
}

export type SwapAction =
  | { do: 'open' }
  /** Leaves the customer, once the swap is done. */
  | { do: 'home' }
  | { do: 'proceed'; caller?: string }
  | { do: 'show'; tab: AnswerTab }
  | { do: 'tick'; tab: AnswerTab; key: string; said: string }
  | { do: 'fill'; serial: string; comments: string }
  | { do: 'send'; serial: string; caller: string };
/** Only done while this line is open and the pop-up is still on this screen. */
export type SwapCommand = { type: typeof V360_SWAP_DO; line: string; step: SwapStep } & SwapAction;
export interface SwapReply { ok: boolean; page: SwapPage }

export type AnswerTab = 'gsm' | 'mpesa';
export const TAB_NAMES: Record<AnswerTab, RegExp> = { gsm: /^GSM Details$/i, mpesa: /^M-?PESA Details$/i };
const ANSWERS: [RegExp, string][] = [
  [/^Airtime Balance/i, 'airtimeBalance'],
  [/^M-?PESA Balance/i, 'mpesaBalance'],
  [/^Fuliza Limit/i, 'fulizaLimit'],
  [/^M-?Shwari Limit/i, 'mshwariLimit'],
  [/^KCB M-?PESA Limit/i, 'kcbLimit'],
  [/^M-?PESA Registration Date/i, 'mpesaRegDate']
];
const CHECKS: [RegExp, CheckKey][] = [
  [/last 72 hours/i, 'recent'],
  [/swap limit/i, 'limit'],
  [/at least .* on network/i, 'tenure'],
  [/high alert/i, 'alert'],
  [/fraud location/i, 'fraud'],
  [/golden/i, 'golden'],
  [/prepaid/i, 'prepaid'],
  [/regulated/i, 'regulated'],
  [/whitelisted/i, 'whitelist'],
  [/iprs/i, 'iprs'],
  [/roaming/i, 'roaming'],
  [/^line is active$/i, 'active']
];

const clean = (s: string | null | undefined): string => (s ?? '').replace(/\s+/g, ' ').trim();
export const nine = (s: string): string => { const d = s.replace(/\D/g, '').slice(-9); return d.length === 9 ? d : ''; };
/** A textarea turns every line break into the same one. */
export const sameText = (a: string, b: string): boolean => a.replace(/\r\n?/g, '\n') === b.replace(/\r\n?/g, '\n');

/** The pop-up on top. While one closes, the next may already be there. */
export function findPopup(doc: Document): HTMLElement | null {
  const open = [...doc.querySelectorAll<HTMLElement>('[role="dialog"]')].filter(d => !d.closest('[aria-hidden="true"], [hidden]'));
  return open.at(-1) ?? null;
}

export const isUsable = (b: HTMLElement): boolean =>
  !(b instanceof HTMLButtonElement && b.disabled) && b.getAttribute('aria-disabled') !== 'true' && !b.querySelector('[role="progressbar"]');

/** Only the button with this one word: "Confirm Details & Proceed Back" and "Refer Customer to Shop" do something else. */
export function findProceed(popup: Element): HTMLButtonElement | null {
  const all = [...popup.querySelectorAll('button')].filter(b => /^proceed$/i.test(clean(b.textContent)));
  return all.length === 1 ? all[0] ?? null : null;
}

function stepOf(popup: Element): SwapStep {
  if (popup.querySelector('input[name="calling_number"]')) return 'calling';
  if (popup.querySelector('input[name="imsiSerial"]')) return 'form';
  if (popup.querySelector('#status-component')) return findProceed(popup) ? 'received' : 'result';
  const titles = [...popup.querySelectorAll('p, h1, h2, h3, h4, h5, h6')].map(p => clean(p.textContent));
  if (titles.some(t => /^Calling Number Pre-?checks Results$/i.test(t))) return 'callerChecks';
  if (titles.some(t => /^SIM Swap Pre-?checks Results$/i.test(t) || /^Checks passed:/i.test(t))) return 'lineChecks';
  if (titles.some(t => /^Secondary Vetting Details$/i.test(t))) return 'answers';
  return 'other';
}

const COMMENT = /^Key Comment\s*:?\s*/i;
/** A comment without its numbers, which differ for each customer. Two with the same words count as the same one. */
export const commentWords = (comment: string): string => clean(comment).replace(/[\d*]+(?:[ .,:/-]+[\d*]+)*/g, '…');
export const isSameComment = (a: string, b: string): boolean => commentWords(a).toLowerCase() === commentWords(b).toLowerCase();

/** Every check is a name with an icon right after it. Only the ticked box is known to mean that it passed. */
function readChecks(popup: Element): { checks: SwapCheck[]; checked: boolean; allOk: boolean; comment: string } {
  const checks: SwapCheck[] = [];
  let waiting = popup.querySelector('[role="progressbar"]') !== null;
  let comment = '';
  for (const p of popup.querySelectorAll('p')) {
    const name = clean(p.textContent);
    // It may have the words of a check in it.
    if (COMMENT.test(name)) { comment = name.replace(COMMENT, ''); continue; }
    const box = p.parentElement;
    const icon = box?.children.length === 2 && box.firstElementChild === p ? box.querySelector('svg') : null;
    const key = CHECKS.find(([is]) => is.test(name))?.[1] ?? null;
    if (icon) checks.push({ name, key, ok: icon.getAttribute('data-testid') === 'CheckBoxIcon' });
    // A known check without its icon is still being looked up.
    else if (key) waiting = true;
  }
  const text = clean(popup.textContent);
  const count = text.match(/Checks passed:\s*(\d+)\s*\/\s*(\d+)/i);
  const saysOk = count ? count[1] === count[2] && Number(count[2]) === checks.length : /Pre-?checks Successful/i.test(text) || /Checks passed:/i.test(text);
  return { checks, checked: checks.length > 0 && !waiting, allOk: saysOk && checks.every(c => c.ok), comment };
}

/** The button that ticks an answer. Once ticked it is disabled, with a cross beside it. */
export function findAnswer(popup: Element, key: string): { value: string; ticked: boolean; button: HTMLButtonElement } | null {
  for (const label of popup.querySelectorAll('p')) {
    if (ANSWERS.find(([is]) => is.test(clean(label.textContent)))?.[1] !== key) continue;
    let row = label.parentElement;
    while (row && row !== popup && !row.querySelector('[data-testid="CheckCircleIcon"]')) row = row.parentElement;
    const icons = row && row !== popup ? row.querySelectorAll('[data-testid="CheckCircleIcon"]') : [];
    const button = icons.length === 1 ? icons[0]?.closest('button') : null;
    if (!row || !button) continue;
    return { value: clean(label.nextElementSibling?.textContent), ticked: button.disabled && row.querySelector('[data-testid="CancelIcon"]') !== null, button };
  }
  return null;
}

export function findTab(popup: Element, tab: AnswerTab): HTMLElement | null {
  return [...popup.querySelectorAll<HTMLElement>('[role="button"]')].find(b => TAB_NAMES[tab].test(clean(b.textContent))) ?? null;
}

/** The "SIM Swap" tile under Quick Actions, by its picture as that is what gets clicked. "SIM Swap OTA" is another one. */
export function findTile(doc: Document): HTMLElement | null {
  const title = [...doc.querySelectorAll('p')].find(p => clean(p.textContent) === 'Quick Actions');
  let box = title?.parentElement ?? null;
  while (box && box !== doc.body) {
    const name = [...box.querySelectorAll('p')].find(p => /^SIM Swap$/i.test(clean(p.textContent)));
    if (name) return name.parentElement?.querySelector<HTMLElement>('img') ?? name.parentElement;
    box = box.parentElement;
  }
  return null;
}

/** Each piece of text on its own, as the sentence follows its heading without a space. */
function textsOf(box: Element | null): string[] {
  if (!box) return [];
  const texts = box.ownerDocument.createTreeWalker(box, NodeFilter.SHOW_TEXT);
  const all: string[] = [];
  while (texts.nextNode()) all.push(clean(texts.currentNode.textContent));
  return all.filter(Boolean);
}

/** null while the status is not on this page. */
export function isBarred(doc: Document): boolean | null {
  const label = [...doc.querySelectorAll('p')].find(p => clean(p.textContent) === 'CBS Status');
  const status = clean(label?.nextElementSibling?.textContent);
  return status ? /barring|barred/i.test(status) : null;
}

function openLine(doc: Document): string {
  for (const p of doc.querySelectorAll('p')) {
    const m = clean(p.textContent).match(/^Search Results (?:of|for)\s*:\s*(\d{9,12})$/i);
    if (m) return nine(m[1] ?? '');
  }
  return '';
}

export function readSwapPage(doc: Document): SwapPage {
  const popup = findPopup(doc);
  const page: SwapPage = {
    line: openLine(doc), barred: isBarred(doc) === true, step: popup ? stepOf(popup) : 'none', busy: false, ready: false, caller: '',
    checks: [], checked: false, allOk: false, comment: '', answers: [], serial: '', says: '', swapped: false
  };
  if (popup && page.step === 'other') page.busy = [...popup.querySelectorAll('p')].some(p => /\bin progress\b/i.test(clean(p.textContent)));
  if (!popup || page.step === 'other') return page;
  const next = findProceed(popup);
  page.ready = !!next && isUsable(next);
  if (page.step === 'calling') page.caller = nine(popup.querySelector<HTMLInputElement>('input[name="calling_number"]')?.value ?? '');
  if (page.step === 'callerChecks' || page.step === 'lineChecks') Object.assign(page, readChecks(popup));
  if (page.step === 'answers') {
    const count = clean(popup.textContent).match(/(\d+) of (\d+) correct/i);
    // The button alone is not trusted: View 360's own count must be there too.
    page.ready = page.ready && !!count && Number(count[1]) >= Number(count[2]);
    page.answers = ANSWERS.flatMap(([, key]) => {
      const row = findAnswer(popup, key);
      return row ? [{ key, value: row.value, ticked: row.ticked }] : [];
    });
  }
  if (page.step === 'form') page.serial = popup.querySelector<HTMLInputElement>('input[name="imsiSerial"]')?.value ?? '';
  if (page.step === 'received' || page.step === 'result') {
    page.says = textsOf(popup.querySelector('#status-component')).join(': ');
    page.swapped = page.step === 'result' && /\brequest is successful\b/i.test(page.says) && !/\b(not|un\w+|fail\w*|error)\b/i.test(page.says);
  }
  return page;
}

/** The value of an answer as it goes in the notes, or '' for words such as "Not opted in". */
export function answerText(key: string, value: string): string {
  if (key.endsWith('RegDate')) return hintText(key, { values: [value], complete: true, available: true });
  return /^(?:KES|KSH)?\.?\s*[\d,]+(?:\.\d+)?\s*(?:KES|KSH)?\.?$/i.test(value) ? String(toAmount(value)) : '';
}

export function isSwapPage(m: unknown): m is { type: typeof V360_SWAP_PAGE; page: SwapPage } {
  return !!m && typeof m === 'object' && 'type' in m && m.type === V360_SWAP_PAGE && 'page' in m && !!m.page && typeof m.page === 'object'
    && 'step' in m.page && 'line' in m.page;
}
export function isSwapCommand(m: unknown): m is SwapCommand {
  return !!m && typeof m === 'object' && 'type' in m && m.type === V360_SWAP_DO && 'do' in m && 'line' in m && 'step' in m;
}
