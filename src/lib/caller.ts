/**
 * The caller on the line, as Hodari shows it in a hidden input on the View 360 page: the number in the `value`
 * attribute and a hash of the call's ID in CALL_ATTR. Both are set in one step for an answered inbound call, and
 * emptied when it has ended. Without that input nothing here has any effect.
 */
export const CALLER_INPUT_ID = 'hodari-calling-number';
export const CALL_ATTR = 'data-call';

/** Page to notepad: the caller's number and the hash of the call, both '' when no call is on. */
export const V360_CALLER = 'VPAD_V360_CALLER';
/** Page to notepad: the ID number of the customer open in View 360. Used only to compare, never to fill. */
export const V360_SHOWN = 'VPAD_V360_SHOWN';
/** Notepad to page: the notepad just opened, so say again what is on screen. */
export const V360_HELLO = 'VPAD_V360_HELLO';

/** Page to notepad: what number is this customer calling from? The answer holds that number and nothing else. */
export const V360_ASK_NUMBER = 'VPAD_V360_ASK_NUMBER';
export interface NumberQuestion { type: typeof V360_ASK_NUMBER; idNumber: string }

export type PageReport = { type: typeof V360_CALLER; number: string; call: string } | { type: typeof V360_SHOWN; idNumber: string };

/** The last nine digits of a mobile number, or '' for anything else. Page text is not trusted. */
export function callerNumber(text: unknown): string {
  if (typeof text !== 'string' || text.length > 20) return '';
  return text.replace(/[\s-]/g, '').match(/^(?:\+?254|0)?([17]\d{8})$/)?.[1] ?? '';
}

/** The hash of a call, or '' for anything else. Page text is not trusted. */
export function callHash(text: unknown): string {
  return typeof text === 'string' && /^[A-Za-z0-9]{1,64}$/.test(text) ? text : '';
}

/** What the input says now, number and call together. null when there is no input, or a number without its call. */
export function readCaller(box: Element | null): { number: string; call: string } | null {
  if (!box) return null;
  const number = callerNumber(box.getAttribute('value'));
  if (!number) return { number: '', call: '' };
  const call = callHash(box.getAttribute(CALL_ATTR));
  return call ? { number, call } : null;
}

export function isPageReport(m: unknown): m is PageReport {
  if (!m || typeof m !== 'object' || !('type' in m)) return false;
  if (m.type === V360_CALLER) return 'number' in m && typeof m.number === 'string' && 'call' in m && typeof m.call === 'string';
  return m.type === V360_SHOWN && 'idNumber' in m && typeof m.idNumber === 'string' && m.idNumber.length <= 30;
}

export function isNumberQuestion(m: unknown): m is NumberQuestion {
  return !!m && typeof m === 'object' && 'type' in m && m.type === V360_ASK_NUMBER
    && 'idNumber' in m && typeof m.idNumber === 'string';
}

const plainId = (s: string): string => s.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^0+/, '');
export const sameIdNumber = (a: string, b: string): boolean => plainId(a) === plainId(b);

/** Turns what the open View 360 tabs report into calls. Every tab reports the same call, some of them late. */
export class CallTracker {
  /** The caller on the line now, or ''. */
  number = '';
  /** Goes up by one with every new call. */
  id = 0;
  /** The latest call, and the ones before it. */
  private call = '';
  private older = new Set<string>();
  /** A tab that knew the latest call said that it is over. */
  private ended = false;
  /** Tabs that have reported the latest call. */
  private tabs = new Set<number>();

  /** Returns true when this is a new call. The same call may go and come back, for example when the page reloads. */
  report(tab: number, number: string, call: string): boolean {
    if (!number) {
      // A tab that never saw this call is telling us about an older one.
      if (this.tabs.has(tab)) {
        this.number = '';
        this.ended = true;
      }
      return false;
    }
    if (!call || this.older.has(call)) return false;
    if (call === this.call) {
      // After the end, only a tab that knew the call can bring it back. Any other is late.
      if (!this.ended || this.tabs.has(tab)) {
        this.number = number;
        this.ended = false;
      }
      this.tabs.add(tab);
      return false;
    }
    if (this.call) this.older.add(this.call);
    this.call = call;
    this.number = number;
    this.ended = false;
    this.tabs = new Set([tab]);
    this.id++;
    return true;
  }

  isWatching(tab: number): boolean { return this.tabs.has(tab); }

  /** The page is gone. Once no tab is left to say that the call ended, the number is no longer current. */
  tabClosed(tab: number): void {
    if (this.tabs.delete(tab) && this.tabs.size === 0) this.number = '';
  }
}
