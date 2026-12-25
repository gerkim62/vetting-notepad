import { readFileSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { V360_LINK, V360_UNDO, V360_UNDO_OVER, V360_UPDATE, readView360, type V360Snapshot } from '../../src/lib/view360.js';
import config from '../../src/safaricom-vetting-config.json';
import { V360_ASK_NUMBER, V360_CALLER, V360_SHOWN } from '../../src/lib/caller.js';
import { view360Page, type PageOptions } from './view360-page.js';

type Listener = (m: unknown, s: { id?: string; url?: string; tab?: { id: number } }, r: (x: unknown) => void) => void;
let listener: Listener;
const PAGE = 'https://www.view360.safaricom.co.ke/account-overview';

const snap = (o?: PageOptions): V360Snapshot => {
  const doc = document.implementation.createHTMLDocument();
  doc.body.innerHTML = view360Page(o);
  return readView360(doc)!;
};
function post(type: string, snapshot: V360Snapshot, url = PAGE) {
  const reply = vi.fn();
  listener({ type, snapshot }, { id: 'me', url }, reply);
  return reply;
}
const report = (m: object) => listener(m, { id: 'me', url: PAGE, tab: { id: 7 } }, vi.fn());
let callCount = 0;
/** A call of its own each time, unless a hash is given. */
const call = (number: string, hash = number && `c${++callCount}`, tab = 7) =>
  listener({ type: V360_CALLER, number, call: hash }, { id: 'me', url: PAGE, tab: { id: tab } }, vi.fn());
const show = (idNumber: string) => report({ type: V360_SHOWN, idNumber });
const JANE = '01234567', ANN = '7654321';
const ann = () => snap({ msisdn: '722222222', middle: 'ANN', id: ANN });
function openType(name: string) {
  document.querySelector<HTMLElement>('.type-more')!.click();
  [...document.querySelectorAll<HTMLElement>('#typeSheet [role="option"]')].find(o => o.title.startsWith(name))!.click();
}
const input = (id: string) => document.querySelector<HTMLInputElement>(`#inp_${id}`)!;
const box = (id: string) => input(id).closest('.material-field')!;
const mark = (id: string) => box(id).querySelector('.v360-mark')!.textContent;
const said = (id: string) => box(id).querySelector<HTMLElement>('.said-btn')!;
const press = (id: string, key: string) => input(id).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
const pill = () => document.getElementById('secCounterPill')!.textContent;
const failed = (id: string) => box(id).classList.contains('status-failed');
const counter = (id: string) => document.getElementById(`cnt_${id}`)!;
const message = () => document.querySelector('#msgLine .msg-text')?.textContent ?? '';
const actions = () => [...document.querySelectorAll('#msgLine .msg-act')].map(b => b.textContent);
const act = (label: string) => [...document.querySelectorAll<HTMLElement>('#msgLine button')].find(b => b.textContent === label)!.click();
const pasteBtn = (id: string) => document.querySelector<HTMLElement>(`.paste-btn[data-paste-id="${id}"]`)!;
const setClipboard = (text: string, onWrite: (t: string) => void = () => {}) => Object.defineProperty(navigator, 'clipboard', {
  configurable: true, value: { readText: async () => text, writeText: async (x: string) => { onWrite(x); } }
});
async function clickPaste(id: string) {
  pasteBtn(id).click();
  await new Promise(r => setTimeout(r, 20));
}
const failBtn = (id: string) => document.querySelector<HTMLElement>(`[data-status-btn][data-id="${id}"]`)!;
function answer(id: string, text: string) {
  input(id).focus();
  input(id).value = text;
  input(id).dispatchEvent(new Event('input', { bubbles: true }));
  input(id).blur();
}

beforeAll(async () => {
  const html = readFileSync('src/panel.html', 'utf8');
  document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
  Element.prototype.scrollIntoView ??= () => {};
  window.matchMedia ??= vi.fn(() => ({ matches: false, addEventListener: vi.fn(), addListener: vi.fn() })) as never;
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
  Object.assign(chrome.runtime, { id: 'me', onMessage: { addListener: (l: Listener) => { listener = l; } } });
  await import('../../src/panel.js');
  await vi.waitFor(() => expect(input('sw_name')).toBeTruthy(), { timeout: 5000 });
}, 30000);

beforeEach(() => {
  call('');
  show('');
  if (!document.querySelector('#inp_sw_name')) openType('SIM Swap');
  document.getElementById('btnClear')!.click();
  document.querySelector<HTMLElement>('#msgLine .msg-close')?.click();
});

describe('panel with View 360 answers', () => {
  it('fills primary details as real values that count as passed, with no pass button', () => {
    expect(post(V360_LINK, snap())).toHaveBeenCalledWith({ ok: true });
    expect([input('sw_name').value, input('sw_idnum').value, input('sw_yob').value]).toEqual(["JANE O'DOE", '01234567', '1990']);
    expect(input('sw_name').placeholder).toBe('');
    expect(box('sw_name').className).not.toMatch(/status-(passed|failed)/);
    expect(document.querySelectorAll('[data-status-btn="passed"], [data-confirm-ref]')).toHaveLength(0);
    expect(document.getElementById('mainForm')!.textContent).not.toMatch(/Passed|Failed/);
  });

  it('replaces the details already typed when Send is pressed, and keeps the other answers', () => {
    answer('sw_yob', '1991');
    answer('sw_storo', '500');
    post(V360_LINK, snap());
    expect([input('sw_yob').value, input('sw_storo').value, failed('sw_yob')]).toEqual(['1990', '500', false]);
  });

  it('does not refill a detail the agent emptied', () => {
    post(V360_LINK, snap());
    answer('sw_name', '');
    post(V360_UPDATE, snap());
    expect(input('sw_name').value).toBe('');
  });

  it('replaces filled details when another customer is sent', () => {
    post(V360_LINK, snap());
    post(V360_LINK, snap({ msisdn: '722222222', middle: 'ANN' }));
    expect(input('sw_name').value).toBe("JANE ANN O'DOE");
  });

  it('shows secondary values only as a hint that never counts or gets copied', async () => {
    post(V360_LINK, snap());
    expect(input('sw_mpesa_bal').placeholder).toBe('1,540.75');
    expect([input('sw_fdn1').placeholder, input('sw_fdn2').placeholder]).toEqual(['0700000001', '0700000002']);
    expect(input('sw_regdate').placeholder).toBe('March 2019');
    expect([mark('sw_mpesa_bal'), said('sw_mpesa_bal').textContent]).toEqual(['', `Said ${input('sw_mpesa_bal').placeholder}`]);
    expect(pill()).toBe('0/2 · asked 0/5');
    let copied = '';
    setClipboard('', text => { copied = text; });
    document.getElementById('btnCopy')!.click();
    await vi.waitFor(() => expect(copied).toContain("JANE O'DOE"));
    expect(copied).not.toMatch(/1,540|0700000001|March 2019/);
    expect(JSON.stringify(await chrome.storage.local.get(null as never))).not.toMatch(/1,540|0700000001/);
    answer('sw_mpesa_bal', '1500');
    expect(input('sw_mpesa_bal').placeholder).toBe('');
    expect(mark('sw_mpesa_bal')).toBe('');
  });

  it('marks what cannot be asked, and does not count an answer to it', () => {
    post(V360_LINK, snap({ fulizaOptIn: 'N/A' }));
    expect([mark('sw_fuliza_limit'), input('sw_fuliza_limit').placeholder, said('sw_fuliza_limit').textContent]).toEqual(['', 'Not opted in', '']);
    expect(box('sw_fuliza_limit').classList.contains('cannot-ask')).toBe(true);
    answer('sw_fuliza_limit', '1500.50');
    expect(pill()).toBe('0/2 · asked 0/5');
    post(V360_UPDATE, snap());
    expect(box('sw_fuliza_limit').classList.contains('cannot-ask')).toBe(false);
    expect(pill()).toBe('1/2 · asked 1/5');
  });

  it('shows nothing when a limit of 0 does not tell if the customer opted in, and still counts the answer', () => {
    post(V360_LINK, snap());
    const field = input('sw_mshwari_limit');
    expect([mark('sw_mshwari_limit'), field.value, field.placeholder, field.title, said('sw_mshwari_limit').textContent]).toEqual(['', '', '', '', '']);
    expect(box('sw_mshwari_limit').classList.contains('cannot-ask')).toBe(false);
    answer('sw_mshwari_limit', '0');
    expect(pill()).toBe('1/2 · asked 1/5');
  });

  it('leaves unknown items unmarked', () => {
    post(V360_LINK, snap({ loading: true }));
    expect([mark('sw_mpesa_bal'), input('sw_mpesa_bal').placeholder, mark('sw_storo')]).toEqual(['', '', '']);
  });

  it('says nothing when it fills the form, because the fields show it', () => {
    post(V360_LINK, snap());
    expect(message()).toBe('');
    expect(['sw_name', 'sw_idnum'].map(id => box(id).classList.contains('just-filled') && box(id).classList.contains('growing'))).toEqual([true, true]);
    post(V360_LINK, snap());
    expect([box('sw_name').classList.contains('just-filled'), box('sw_name').classList.contains('growing')]).toEqual([true, false]);
  });

  it('takes away the Undo of a clear when a customer is sent, so it cannot bring the last one back', () => {
    answer('sw_storo', '500');
    document.getElementById('btnClear')!.click();
    expect(actions()).toEqual(['Undo']);
    post(V360_LINK, snap());
    expect([message(), actions(), input('sw_storo').value]).toEqual(['', [], '']);
  });

  it('passes and fails typed answers, and counts them', () => {
    post(V360_LINK, snap());
    answer('sw_idnum', '1234567');
    expect(failed('sw_idnum')).toBe(false);
    answer('sw_mpesa_bal', '900');
    expect(box('sw_mpesa_bal').classList.contains('status-failed')).toBe(true);
    answer('sw_fdn1', '0700000001');
    answer('sw_fdn2', '0700000002');
    expect(pill()).toBe('1/2 · asked 2/5');
    answer('sw_mpesa_bal', '1500');
    expect(pill()).toBe('2/2 ✓ · asked 2/5');
  });

  it('fails the same dialled number given twice', () => {
    post(V360_LINK, snap());
    answer('sw_fdn1', '0700000001');
    answer('sw_fdn2', '700000001');
    expect(box('sw_fdn2').classList.contains('status-failed')).toBe(true);
  });

  it('lets the agent override either way until the answer is edited', () => {
    post(V360_LINK, snap());
    answer('sw_mpesa_bal', '900');
    failBtn('sw_mpesa_bal').click();
    expect(failed('sw_mpesa_bal')).toBe(false);
    input('sw_mpesa_bal').focus();
    input('sw_mpesa_bal').blur();
    post(V360_UPDATE, snap());
    expect(failed('sw_mpesa_bal')).toBe(false);
    answer('sw_mpesa_bal', '901');
    expect(failed('sw_mpesa_bal')).toBe(true);
    failBtn('sw_yob').click();
    post(V360_UPDATE, snap());
    expect(failed('sw_yob')).toBe(true);
  });

  it('judges a balance only when the field is left, but a full year at once', () => {
    post(V360_LINK, snap());
    const type = (id: string, text: string) => {
      input(id).focus();
      input(id).value = text;
      input(id).dispatchEvent(new Event('input', { bubbles: true }));
    };
    type('sw_mpesa_bal', 'KES 900');
    expect(failed('sw_mpesa_bal')).toBe(false);
    input('sw_mpesa_bal').blur();
    expect(failed('sw_mpesa_bal')).toBe(true);
    type('sw_yob', '1991');
    expect(failed('sw_yob')).toBe(true);
    type('sw_yob', '199');
    expect(failed('sw_yob')).toBe(false);
  });

  it('flags an answer it cannot confirm instead of quietly passing it', () => {
    post(V360_LINK, snap({ fdnPage: '1–3 of 24' }));
    answer('sw_fdn1', '0799999999');
    expect(mark('sw_fdn1')).toBe('Search 360');
    answer('sw_fdn1', '0700000003');
    expect(mark('sw_fdn1')).toBe('Called once');
  });

  it('checks earlier answers when details arrive later, for the same customer only', () => {
    post(V360_LINK, snap({ loading: true }));
    answer('sw_mpesa_bal', '900');
    expect(box('sw_mpesa_bal').classList.contains('status-failed')).toBe(false);
    expect(post(V360_UPDATE, snap({ msisdn: '722222222' }))).toHaveBeenCalledWith({ ok: false });
    expect(box('sw_mpesa_bal').classList.contains('status-failed')).toBe(false);
    expect(post(V360_UPDATE, snap())).toHaveBeenCalledWith({ ok: true });
    expect(box('sw_mpesa_bal').classList.contains('status-failed')).toBe(true);
  });

  it('fails a date that matches nothing on screen, until the M-PESA date shows that it was right', () => {
    post(V360_LINK, snap({ loading: true }));
    answer('sw_regdate', '6/2020');
    expect([failed('sw_regdate'), mark('sw_regdate')]).toEqual([true, '']);
    post(V360_UPDATE, snap());
    expect([failed('sw_regdate'), mark('sw_regdate')]).toEqual([false, '']);
    answer('sw_regdate', '10/2026');
    expect(failed('sw_regdate')).toBe(true);
  });

  it('forgets the customer on Clear, and never stores them', async () => {
    post(V360_LINK, snap());
    answer('sw_yob', '1990');
    expect(JSON.stringify(await chrome.storage.local.get(null as never))).not.toContain('01234567');
    document.getElementById('btnClear')!.click();
    expect(input('sw_name').value).toBe('');
    expect(post(V360_UPDATE, snap())).toHaveBeenCalledWith({ ok: false });
  });

  it('ignores messages from other sites', () => {
    expect(post(V360_LINK, snap(), 'https://example.com/')).not.toHaveBeenCalled();
    expect(input('sw_name').value).toBe('');
  });

  it('follows the phone format in the counter and underline', () => {
    const slots = () => document.querySelectorAll('#track_sw_callno .slot').length;
    for (const [typed, count, n] of [['0711 111 111', '10/10', 10], ['711111111', '9/9', 9], ['254711111111', '12/12', 12], ['+254711111111', '13/13', 13]] as const) {
      answer('sw_callno', typed);
      expect(counter('sw_callno').textContent).toBe(count);
      expect(counter('sw_callno').querySelector('[aria-label="Complete"]')).toBeTruthy();
      expect(slots()).toBe(n);
    }
  });

  it('shows a tick, a triangle, or a red count with no icon', () => {
    answer('sw_callno', '07111111111');
    expect(counter('sw_callno').classList.contains('overflow')).toBe(true);
    expect(counter('sw_callno').querySelector('svg')).toBeTruthy();
    answer('sw_idnum', '1234567');
    expect(counter('sw_idnum').textContent).toBe('7/7');
    failBtn('sw_idnum').click();
    expect(counter('sw_idnum').className).toMatch(/failed/);
    expect(counter('sw_idnum').querySelector('svg')).toBeNull();
  });

  it('pastes into the active field from the keyboard shortcut, and checks it', async () => {
    post(V360_LINK, snap());
    setClipboard('0711 222 333');
    input('sw_callno').focus();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'V', code: 'KeyV', ctrlKey: true, shiftKey: true, bubbles: true }));
    await vi.waitFor(() => expect(input('sw_callno').value).toBe('0711222333'));
  });

  it('asks for a second click before a wrong paste', async () => {
    setClipboard('12345678');
    await clickPaste('sw_callno');
    expect(input('sw_callno').value).toBe('');
    expect(box('sw_callno').querySelector('.paste-ask')!.textContent).toBe('Not a phone number');
    expect(pasteBtn('sw_callno').querySelector('.ring')).toBeTruthy();
    expect(message()).toBe('Not pasted. Click again to paste anyway');
    await clickPaste('sw_callno');
    expect(input('sw_callno').value).toBe('12345678');
    expect(pasteBtn('sw_callno').querySelector('.ring')).toBeNull();
    act('Undo');
    expect(input('sw_callno').value).toBe('');
  });

  it('drops the question when the agent types, moves to another field, or copies something else', async () => {
    const asking = () => [...document.querySelectorAll('.asking')].map(e => e.querySelector('.mat-input')!.id);
    setClipboard('hello');
    await clickPaste('sw_callno');
    answer('sw_idnum', '1');
    expect(asking()).toEqual([]);
    await clickPaste('sw_callno');
    await clickPaste('sw_msisdn');
    expect(asking()).toEqual(['inp_sw_msisdn']);
    setClipboard('world');
    await clickPaste('sw_msisdn');
    expect(input('sw_msisdn').value).toBe('');
    setClipboard('0711222333');
    await clickPaste('sw_msisdn');
    expect([input('sw_msisdn').value, asking()]).toEqual(['0711222333', []]);
  });

  it('stops asking after five seconds', async () => {
    setClipboard('hello');
    vi.useFakeTimers();
    try {
      pasteBtn('sw_callno').click();
      await vi.advanceTimersByTimeAsync(100);
      expect(box('sw_callno').classList.contains('asking')).toBe(true);
      await vi.advanceTimersByTimeAsync(5000);
      expect(box('sw_callno').classList.contains('asking')).toBe(false);
      expect(message()).toBe('');
    } finally {
      vi.useRealTimers();
    }
  });

  it('puts a copied Bio Card value in its own field, and asks in the others', async () => {
    setClipboard('First Name\nJANE\nMiddle Name\nN/A\nLast Name\nDOE\nD.O.B\n14/03/1990\nID Number\n12345678');
    await clickPaste('sw_idnum');
    expect(input('sw_idnum').value).toBe('12345678');
    await clickPaste('sw_callno');
    expect(box('sw_callno').querySelector('.paste-ask')!.textContent).toBe('Copied 360 text');
    expect(input('sw_callno').value).toBe('');
  });

  it('reminds about steps that are not done after copying', async () => {
    post(V360_LINK, snap());
    document.getElementById('btnCopy')!.click();
    await vi.waitFor(() => expect(message()).toContain('Not done yet'));
  });

  it('never fills the ID of a third party caller with the owner of the line', () => {
    const caller = config.types.flatMap(x => x.required).find(f => f.id === 'bar3_caller_id');
    expect(caller?.v360PasteOnly).toBe(true);
  });
});

describe('taking back a Send from View 360', () => {
  const tell = vi.fn(async (_tab: number, _m: { type: string }) => {});
  const from = (type: string, snapshot?: V360Snapshot, tab = 7) => {
    const reply = vi.fn();
    listener({ type, snapshot }, { id: 'me', url: PAGE, tab: { id: tab } }, reply);
    return reply.mock.calls[0]?.[0];
  };
  const undo = (tab?: number) => from(V360_UNDO, undefined, tab);
  const over = () => tell.mock.calls.filter(([tab, m]) => tab === 7 && m.type === V360_UNDO_OVER).length;
  const details = () => ['sw_name', 'sw_idnum', 'sw_yob', 'sw_storo'].map(id => input(id).value);
  const realTabs = chrome.tabs;
  beforeEach(() => {
    tell.mockClear();
    Object.assign(chrome, { tabs: { ...realTabs, sendMessage: tell } });
  });
  afterAll(() => { Object.assign(chrome, { tabs: realTabs }); });

  it('puts back what was typed before, once', () => {
    answer('sw_yob', '1991');
    answer('sw_storo', '500');
    from(V360_LINK, snap());
    expect(details()).toEqual(["JANE O'DOE", JANE, '1990', '500']);
    expect(undo()).toEqual({ ok: true });
    expect(details()).toEqual(['', '', '1991', '500']);
    expect(from(V360_UPDATE, snap())).toEqual({ ok: false });
    expect(undo()).toEqual({ ok: false });
  });

  it('brings back the customer before, and a second Send of the same one does not get in the way', () => {
    from(V360_LINK, snap());
    answer('sw_storo', '500');
    from(V360_LINK, ann());
    from(V360_LINK, ann());
    expect(details()).toEqual(["JANE ANN O'DOE", ANN, '1990', '']);
    expect(undo()).toEqual({ ok: true });
    expect(details()).toEqual(["JANE O'DOE", JANE, '1990', '500']);
  });

  it('is over, and says so once, when the agent changes anything', () => {
    from(V360_LINK, snap());
    answer('sw_storo', '5');
    answer('sw_storo', '50');
    expect([over(), undo()]).toEqual([1, { ok: false }]);
    expect(details()).toEqual(["JANE O'DOE", JANE, '1990', '50']);
    from(V360_LINK, snap());
    failBtn('sw_yob').click();
    expect(over()).toBe(2);
    from(V360_LINK, snap());
    document.getElementById('btnClear')!.click();
    expect([over(), undo(), details()]).toEqual([3, { ok: false }, ['', '', '', '']]);
  });

  it('is over when another call starts', () => {
    call('711111111');
    from(V360_LINK, snap());
    call('');
    expect(over()).toBe(0);
    call('722222222');
    expect([over(), undo()]).toEqual([1, { ok: false }]);
  });

  it('is not over because of details that follow, or another type being opened', () => {
    from(V360_LINK, snap({ loading: true }));
    from(V360_UPDATE, snap());
    openType('M-PESA PIN Unlock');
    expect(document.querySelector('#inp_sw_name')).toBeNull();
    openType('SIM Swap');
    expect([over(), undo()]).toEqual([0, { ok: true }]);
    expect(details()).toEqual(['', '', '', '']);
  });

  it('answers only the tab that sent', () => {
    from(V360_LINK, snap());
    expect([undo(8), undo(7)]).toEqual([{ ok: false }, { ok: true }]);
  });
});

describe('calling number and the next customer', () => {
  /** Lets short messages run out, so the one that stays is on show. */
  const settle = async () => { await vi.advanceTimersByTimeAsync(8000); };
  beforeAll(() => { vi.useFakeTimers(); });
  beforeEach(settle);
  afterAll(() => { vi.useRealTimers(); });
  const copy = async () => {
    let done = '';
    setClipboard('', x => { done = x; });
    document.getElementById('btnCopy')!.click();
    await vi.waitFor(() => expect(done).not.toBe(''));
    await settle();
  };
  const clear = () => document.getElementById('btnClear')!.click();

  it('fills an empty form, and replaces a number that stands alone', () => {
    call('711111111');
    expect(input('sw_callno').value).toBe('711111111');
    expect(box('sw_callno').classList.contains('just-filled')).toBe(true);
    expect(message()).not.toMatch(/New|Last|Recopy/);
    call('');
    expect(input('sw_callno').value).toBe('711111111');
    call('722222222');
    expect(input('sw_callno').value).toBe('722222222');
    answer('sw_callno', '0733333333');
    call('');
    call('744444444');
    expect(input('sw_callno').value).toBe('744444444');
  });

  it('takes the same hash for the same call after the box was empty, and fills it again only in a cleared form', () => {
    call('711111111', 'same1');
    answer('sw_storo', '500');
    call('');
    call('711111111', 'same1');
    expect(message()).not.toMatch(/New|Last|Recopy/);
    call('');
    clear();
    expect(input('sw_callno').value).toBe('');
    call('711111111', 'same1');
    expect(input('sw_callno').value).toBe('711111111');
  });

  it('warns when the same person calls again', () => {
    call('711111111', 'again1');
    answer('sw_storo', '500');
    call('');
    call('711111111', 'again2');
    expect(message()).toBe('Last SIM Swap not copied');
  });

  it('ignores a number without a proper hash, and a late tab with an older call', () => {
    call('711111111', '');
    call('711111111', 'not a hash');
    report({ type: V360_CALLER, number: '711111111' });
    expect(input('sw_callno').value).toBe('');
    call('711111111', 'late1');
    call('722222222', 'late2');
    answer('sw_storo', '500');
    call('733333333', '');
    call('711111111', 'late1', 8);
    call('', '', 8);
    expect([message(), input('sw_callno').value]).toEqual(['', '722222222']);
    clear();
    expect(input('sw_callno').value).toBe('722222222');
  });

  it('is the same in every type, while other answers stay in theirs', () => {
    call('711111111');
    openType('PUK Retrieval');
    expect(input('puk_callno').value).toBe('711111111');
    answer('puk_callno', '0722222222');
    openType('Agent Reversal');
    expect(input('ar_callno').value).toBe('0722222222');
    expect(input('ar_till_msisdn').value).toBe('');
    expect(box('ar_callno').querySelector('.req-mark')).toBeNull();
    openType('SIM Swap');
    expect([input('sw_callno').value, input('sw_msisdn').value]).toEqual(['0722222222', '']);
  });

  it('changes nothing on a new call, and names what was not copied', async () => {
    call('711111111');
    openType('PUK Retrieval');
    answer('puk_name', 'JANE');
    openType('SIM Swap');
    answer('sw_storo', '500');
    await copy();
    call('');
    expect(message()).not.toMatch(/New|Last|Recopy/);
    call('722222222');
    expect([input('sw_storo').value, input('sw_callno').value]).toEqual(['500', '711111111']);
    expect(message()).toBe('Last PUK Retrieval not copied');
    answer('sw_storo', '600');
    expect(message()).toBe('Last PUK Retrieval not copied, recopy SIM Swap');
    expect(actions()).toEqual(['Clear']);
    act('Clear');
    expect([input('sw_storo').value, input('sw_callno').value]).toEqual(['', '722222222']);
    openType('PUK Retrieval');
    expect([input('puk_name').value, input('puk_callno').value]).toEqual(['', '722222222']);
    act('Undo');
    expect([input('puk_name').value, input('puk_callno').value]).toEqual(['JANE', '711111111']);
    expect(message()).toBe('Last PUK Retrieval not copied, recopy SIM Swap');
  });

  it('never calls a copied note not copied, whatever is done after', async () => {
    call('711111111');
    post(V360_LINK, snap());
    answer('sw_fuliza_limit', '1500.50');
    await copy();
    document.querySelector<HTMLElement>('[data-action-id="swap_apps_wiped"]')!.click();
    call('722222222');
    expect(message()).toBe('Recopy last SIM Swap');
    await copy();
    await settle();
    expect(message()).toBe('New caller');
  });

  it('clears by itself for a new caller once everything is copied, and Undo brings it back as the previous one', async () => {
    call('711111111');
    post(V360_LINK, snap());
    answer('sw_storo', '500');
    await copy();
    call('722222222');
    expect([message(), actions()]).toEqual(['Cleared for the new caller', ['Undo']]);
    expect([input('sw_callno').value, input('sw_storo').value, input('sw_name').value]).toEqual(['722222222', '', '']);
    act('Undo');
    expect([input('sw_callno').value, input('sw_storo').value, mark('sw_callno')]).toEqual(['711111111', '500', 'Previous caller']);
    expect(message()).toBe('New caller');
    openType('PUK Retrieval');
    expect([input('puk_callno').value, input('puk_name').value, mark('puk_callno')]).toEqual(['722222222', '', '']);
  });

  it('gives empty forms to the new caller, keeps the work of the one before, and clears only that', async () => {
    call('711111111');
    post(V360_LINK, snap());
    answer('sw_storo', '500');
    openType('PUK Retrieval');
    document.getElementById('btnClear')!.click();
    act('Undo');
    openType('Agent Reversal');
    call('722222222');
    expect([input('ar_callno').value, mark('ar_callno')]).toEqual(['722222222', '']);
    expect(message()).toBe('Last SIM Swap not copied');
    openType('SIM Swap');
    expect([input('sw_callno').value, mark('sw_callno'), box('sw_callno').classList.contains('old-number')]).toEqual(['711111111', 'Previous caller', true]);
    let note = '';
    setClipboard('', x => { note = x; });
    document.getElementById('btnCopy')!.click();
    await vi.waitFor(() => expect(note).toContain('711111111'));
    expect(note).not.toContain('722222222');
    answer('sw_storo', '600');
    openType('Agent Reversal');
    answer('ar_till_msisdn', '0733333333');
    act('Clear');
    expect([input('ar_callno').value, input('ar_till_msisdn').value]).toEqual(['722222222', '0733333333']);
    openType('SIM Swap');
    expect([input('sw_callno').value, input('sw_storo').value, input('sw_name').value, mark('sw_callno')]).toEqual(['722222222', '', '', '']);
    act('Undo');
    expect([input('sw_callno').value, input('sw_storo').value, mark('sw_callno')]).toEqual(['711111111', '600', 'Previous caller']);
  });

  it('keeps each number apart over several calls, and frees a form that is emptied by hand', () => {
    call('711111111');
    answer('sw_storo', '500');
    call('722222222');
    openType('PUK Retrieval');
    answer('puk_name', 'ANN');
    call('733333333');
    expect([input('puk_callno').value, mark('puk_callno')]).toEqual(['722222222', 'Previous caller']);
    openType('SIM Swap');
    expect(input('sw_callno').value).toBe('711111111');
    answer('sw_storo', '');
    expect([input('sw_callno').value, mark('sw_callno')]).toEqual(['733333333', '']);
    answer('sw_callno', '0744444444');
    openType('PUK Retrieval');
    expect(input('puk_callno').value).toBe('722222222');
  });

  it('has nothing to copy in a type that only View 360 filled', () => {
    call('711111111');
    post(V360_LINK, snap());
    call('722222222');
    expect(message()).toBe('New caller');
    answer('sw_storo', '500');
    expect(message()).toBe('Last SIM Swap not copied');
  });

  it('offers Clear for a filled number only once its call has ended', () => {
    const btn = document.getElementById('btnClear') as HTMLButtonElement;
    const state = () => [btn.style.display, btn.classList.contains('idle')];
    call('711111111');
    const during = state();
    call('');
    expect([during, state()]).toEqual([['', true], ['', false]]);
    clear();
    expect(state()).toEqual(['', true]);
    expect(input('sw_callno').value).toBe('');
  });

  it('says there is nothing to clear, and keeps the Undo of a clear when pressed again', () => {
    clear();
    document.querySelector<HTMLElement>('#msgLine .msg-close')?.click();
    clear();
    expect([message(), actions()]).toEqual(['Nothing to clear', []]);
    answer('sw_storo', '500');
    clear();
    expect([message(), actions()]).toEqual(['Cleared', ['Undo']]);
    clear();
    expect([message(), actions()]).toEqual(['Cleared', ['Undo']]);
    act('Undo');
    expect([input('sw_storo').value, message()]).toEqual(['500', '']);
  });

  it('counts a failed mark, a decline and a linked customer as something to clear, but not a filled number', () => {
    const cleared = () => { clear(); const was = message(); document.querySelector<HTMLElement>('#msgLine .msg-close')?.click(); return was; };
    cleared();
    call('711111111');
    expect(cleared()).toBe('Nothing to clear');
    expect(input('sw_callno').value).toBe('711111111');
    document.querySelector<HTMLElement>('[data-status-btn="failed"][data-id="sw_name"]')!.click();
    expect(cleared()).toBe('Cleared');
    post(V360_LINK, snap({ refs: {} }));
    expect(cleared()).toBe('Cleared');
    call('');
  });

  it('puts back a customer filled from 360 that was cleared', () => {
    post(V360_LINK, snap());
    clear();
    expect(input('sw_name').value).toBe('');
    act('Undo');
    expect([input('sw_name').value, input('sw_idnum').value]).toEqual(["JANE O'DOE", '01234567']);
  });

  it('keeps a closed warning closed until someone else calls', () => {
    answer('sw_storo', '500');
    call('733333333');
    expect(message()).toBe('Last SIM Swap not copied');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(message()).toBe('');
    answer('sw_storo', '600');
    expect(message()).toBe('');
    call('744444444');
    expect(message()).toBe('Last SIM Swap not copied');
    call('');
    clear();
  });

  it('says only "New caller" once everything is copied', async () => {
    call('711111111');
    answer('sw_storo', '500');
    call('722222222');
    expect(message()).toBe('Last SIM Swap not copied');
    await copy();
    expect(message()).toBe('New caller');
  });

  it('counts a copied decline as copied', async () => {
    call('711111111');
    answer('sw_storo', '500');
    let done = '';
    setClipboard('', x => { done = x; });
    document.getElementById('btnDecline')!.click();
    document.querySelector<HTMLElement>('[data-reason="sw_call_inactive"]')!.click();
    await vi.waitFor(() => expect(done).toMatch(/^Swap: Declined/));
    await settle();
    call('722222222');
    expect(message()).toBe('Cleared for the new caller');
  });

  it('treats a number the agent typed before it was reported as the same call', () => {
    answer('sw_callno', '0711111111');
    answer('sw_storo', '500');
    call('711111111');
    expect(message()).not.toMatch(/New|Last|Recopy/);
  });

  it('clears the other types even when the open one is empty', () => {
    answer('sw_storo', '500');
    openType('PUK Retrieval');
    clear();
    openType('SIM Swap');
    expect(input('sw_storo').value).toBe('');
  });

  it('does not copy a form that holds only a filled number', () => {
    let done = '';
    setClipboard('', x => { done = x; });
    call('711111111');
    document.getElementById('btnCopy')!.click();
    expect(done).toBe('');
  });

  it('notices another customer in View 360 when there is no number, without filling anything', async () => {
    post(V360_LINK, snap());
    answer('sw_storo', '500');
    show(JANE);
    await settle();
    expect(message()).toBe('');
    show(ANN);
    expect(message()).toBe('Last SIM Swap not copied');
    expect([input('sw_idnum').value, input('sw_storo').value]).toEqual([JANE, '500']);
    show('1234567');
    expect(message()).toBe('');
    show(ANN);
    call('711111111');
    expect(message()).toBe('Last SIM Swap not copied');
    act('Clear');
    answer('sw_storo', '1');
    await settle();
    show(JANE);
    expect(message()).toBe('');
  });

  it('does not take a wrong ID number from the customer for a new customer', async () => {
    show(JANE);
    answer('sw_idnum', '7777777');
    expect(message()).not.toMatch(/New|Last|Recopy/);
    show(ANN);
    expect(message()).toBe('Last SIM Swap not copied');
  });

  it('starts over in every type when another customer is sent', () => {
    call('711111111');
    answer('sw_storo', '500');
    openType('PUK Retrieval');
    answer('puk_idnum', JANE);
    answer('puk_callno', '0711000000');
    post(V360_LINK, ann());
    expect([input('puk_idnum').value, input('puk_callno').value]).toEqual([ANN, '711111111']);
    openType('SIM Swap');
    expect([input('sw_storo').value, input('sw_idnum').value]).toEqual(['', ANN]);
  });

  it('starts over on Send after a new call, even with no ID number in the form', () => {
    call('711111111');
    answer('sw_storo', '500');
    call('722222222');
    post(V360_LINK, snap());
    expect([input('sw_storo').value, input('sw_callno').value, input('sw_name').value]).toEqual(['', '722222222', "JANE O'DOE"]);
  });

  it('puts the details in every type in use when the same customer is sent', () => {
    call('711111111');
    openType('PUK Retrieval');
    answer('puk_name', 'WRONG');
    openType('SIM Swap');
    answer('sw_storo', '500');
    post(V360_LINK, snap());
    expect(input('sw_storo').value).toBe('500');
    openType('PUK Retrieval');
    expect(input('puk_name').value).toBe("JANE O'DOE");
  });

  it('after auto-clear, empties only the open type, and puts in the number of a newer call', async () => {
    const autoClear = (seconds: number) => document.querySelector<HTMLElement>(`#autoClearChips [data-ac="${seconds}"]`)!.click();
    document.getElementById('menuItemSettings')!.click();
    autoClear(5);
    call('711111111');
    openType('PUK Retrieval');
    answer('puk_name', 'JANE');
    await copy();
    expect([input('puk_name').value, input('puk_callno').value]).toEqual(['', '']);
    answer('puk_name', 'JANE');
    openType('SIM Swap');
    answer('sw_storo', '500');
    call('722222222');
    await copy();
    expect(input('sw_storo').value).toBe('');
    openType('PUK Retrieval');
    expect(input('puk_name').value).toBe('JANE');
    await copy();
    expect([input('puk_name').value, input('puk_callno').value]).toEqual(['', '722222222']);
    autoClear(0);
    document.getElementById('settingsView')!.style.display = 'none';
  });

  it('tells the page the calling number only for the same customer and the same call', () => {
    const ask = (idNumber: string, url = PAGE) => {
      const reply = vi.fn();
      listener({ type: V360_ASK_NUMBER, idNumber }, { id: 'me', url }, reply);
      return reply.mock.calls[0]?.[0];
    };
    answer('sw_callno', '0711111111');
    expect(ask(JANE)).toEqual({ number: '' });
    answer('sw_idnum', JANE);
    expect(ask(JANE)).toEqual({ number: '711111111' });
    expect(input('sw_callno').value).toBe('0711111111');
    expect([ask(ANN), ask('')]).toEqual([{ number: '' }, { number: '' }]);
    expect(ask(JANE, 'https://example.com/')).toBeUndefined();
    post(V360_LINK, snap());
    expect(ask(JANE)).toEqual({ number: '711111111' });
    call('722222222');
    expect(ask(JANE)).toEqual({ number: '' });
    clear();
    expect(ask(JANE)).toEqual({ number: '' });
  });

  it('marks exactly one calling number in every type that has questions', () => {
    for (const t of config.types) {
      const marked = [...t.required, ...t.optional].filter(f => 'caller' in f && f.caller);
      expect(marked.map(f => f.role), t.id).toEqual('contacts' in t ? [] : ['identifier']);
    }
  });
});

describe('quick fill of what the customer said', () => {
  const dbl = (el: Element) => el.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
  beforeEach(() => { post(V360_LINK, snap()); });

  it('fills the grey value with the button, and counts it as passed', () => {
    said('sw_fuliza_limit').click();
    expect([input('sw_fuliza_limit').value, pill()]).toEqual(['1500.50', '1/2 · asked 1/5']);
    expect(said('sw_fuliza_limit').textContent).toBe('');
  });

  it('fills on a double click anywhere on the row, but not on its buttons or on a single click', () => {
    input('sw_fuliza_limit').click();
    dbl(pasteBtn('sw_fuliza_limit'));
    expect(input('sw_fuliza_limit').value).toBe('');
    dbl(box('sw_fuliza_limit').querySelector('.mat-label')!);
    expect(input('sw_fuliza_limit').value).toBe('1500.50');
  });

  it('fills with the right arrow and goes to the next question that can be asked', () => {
    input('sw_mpesa_bal').focus();
    press('sw_mpesa_bal', 'ArrowRight');
    expect(input('sw_mpesa_bal').value).not.toBe('');
    expect(document.activeElement!.id).toBe('inp_sw_fuliza_limit');
    press('sw_fuliza_limit', 'Enter');
    expect(input('sw_fuliza_limit').value).toBe('');
  });

  it('never replaces typed text, a failed question, or one that cannot be asked', () => {
    answer('sw_fuliza_limit', '9');
    press('sw_fuliza_limit', 'ArrowRight');
    dbl(box('sw_fuliza_limit'));
    expect(input('sw_fuliza_limit').value).toBe('9');
    failBtn('sw_mpesa_bal').click();
    dbl(box('sw_mpesa_bal'));
    dbl(box('sw_mshwari_limit'));
    dbl(box('sw_name'));
    expect([input('sw_mpesa_bal').value, input('sw_mshwari_limit').value]).toEqual(['', '']);
  });

  it('writes a month and year short on the button only', () => {
    expect(said('sw_regdate').textContent).toMatch(/^Said \d{1,2}\/\d{4}$/);
    said('sw_regdate').click();
    expect(input('sw_regdate').value).toMatch(/^[A-Z][a-z]+ \d{4}$/);
    expect(failed('sw_regdate')).toBe(false);
  });

  it('never offers a number that the other box of the pair already has', () => {
    const second = input('sw_fdn2').placeholder;
    answer('sw_fdn1', second);
    expect(input('sw_fdn2').placeholder).not.toBe(second);
    said('sw_fdn2').click();
    expect([input('sw_fdn2').value === second, failed('sw_fdn2'), failed('sw_fdn1')]).toEqual([false, false, false]);
  });
});

describe('the Decline button', () => {
  const btn = () => document.getElementById('btnDecline')!;
  const scrim = () => document.getElementById('declineScrim')!;
  const tiles = () => [...document.querySelectorAll<HTMLElement>('#declinePanel button')];
  const tile = (name: string, nth = 0) => tiles().filter(b => b.textContent === name)[nth]!;
  const key = (k: string) => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  const settle = () => new Promise(r => setTimeout(r, 20));
  const gone = () => vi.waitFor(() => expect(scrim().hidden).toBe(true));
  let copied: string[] = [];
  beforeEach(() => { copied = []; setClipboard('', t => copied.push(t)); });
  afterEach(async () => { document.dispatchEvent(new Event('pointerdown', { bubbles: true })); await gone(); });
  const first = () => copied.at(-1)?.split('\n')[0];

  it('copies the note in two clicks and shows the reason', async () => {
    answer('sw_callno', '712345678');
    btn().click();
    expect(scrim().hidden).toBe(false);
    expect([...document.querySelectorAll('#declinePanel h3')].map(h => h.textContent)).toEqual(['Calling Number', 'Line to Swap']);
    expect(tiles().map(b => b.textContent)).toEqual(['Not Active', 'Swapped <72h', 'AON <30d', 'Roaming', '2 Swaps/24h', 'Fraud Location', 'Not Safaricom',
      'Pooled', 'Whitelisted', 'Golden Number', 'No Answer', 'AON <2d', 'High Alert', 'Roaming', 'Barring/Divert', 'Failed Twice', 'Consent Refused', 'Fraud Location']);
    expect(tiles().some(b => b.title)).toBe(false);
    expect(tiles().filter(b => b.dataset.span === '3').map(b => b.textContent)).toEqual(['Roaming', '2 Swaps/24h', 'Fraud Location', 'Not Safaricom', 'Consent Refused', 'Fraud Location']);
    tile('Roaming').click();
    await settle();
    expect(copied).toEqual(['Swap: Declined, calling no. roaming, email customercare or advantage\nCalling No: 712345678']);
    expect([btn().textContent, btn().classList.contains('on')]).toEqual(['Roaming', true]);
    // Still there, with the tile picked, and taking no more picks.
    expect([scrim().hidden, tile('Roaming').getAttribute('aria-checked'), document.body.classList.contains('declining')]).toEqual([false, 'true', true]);
    tile('Not Active').click();
    await gone();
    expect(copied).toHaveLength(1);
    expect([document.body.classList.contains('declining'), document.activeElement]).toEqual([false, btn()]);
  });

  it('keeps one reason, which can be changed or taken off', async () => {
    btn().click(); tile('Golden Number').click(); await settle();
    btn().click();
    expect(document.activeElement!.textContent).toBe('Golden Number');
    tile('Fraud Location', 1).click(); await settle();
    expect(first()).toBe('Swap: Declined, line to swap in fraud location, visit RC');
    btn().click(); tile('Fraud Location', 1).click(); await settle();
    expect([copied.length, btn().textContent, btn().classList.contains('on')]).toEqual([2, 'Decline', false]);
    expect(document.getElementById('btnCopy')!.classList.contains('done')).toBe(false);
  });

  it('waits before the first info tip of a field, but not from one to the next, nor on a click', async () => {
    const tip = () => document.querySelector<HTMLElement>('.saka-popover')?.dataset.ownerBtn;
    const wait = (ms = 430) => new Promise(r => setTimeout(r, ms));
    const info = (id: string) => document.querySelector<HTMLElement>(`.mat-info-btn[data-info-id="${id}"]`)!;
    const mouse = (id: string, type: string) => info(id).dispatchEvent(new MouseEvent(type));
    mouse('sw_name', 'mouseenter');
    mouse('sw_name', 'mouseleave');
    await wait();
    expect(tip()).toBeUndefined();
    mouse('sw_name', 'mouseenter');
    expect(tip()).toBeUndefined();
    await wait();
    expect(tip()).toBe('sw_name');
    mouse('sw_name', 'mouseleave');
    mouse('sw_idnum', 'mouseenter');
    expect(tip()).toBe('sw_idnum');
    mouse('sw_idnum', 'mouseleave');
    await wait(330);
    expect(tip()).toBeUndefined();
    mouse('sw_name', 'mouseenter');
    info('sw_name').click();
    expect(tip()).toBe('sw_name');
    info('sw_name').click();
    await wait();
    expect(tip()).toBeUndefined();
  });

  it('shows the details of a reason on hover, and takes them away', async () => {
    const tip = () => document.querySelector('.tile-tip')?.textContent;
    const wait = (ms = 430) => new Promise(r => setTimeout(r, ms));
    const mouse = (el: HTMLElement, type: string) => el.dispatchEvent(new MouseEvent(type));
    btn().click();
    mouse(tile('No Answer'), 'mouseenter');
    expect(tip()).toBeUndefined();
    await wait();
    expect(tip()).toBe('Outbound call made twice to line to swap, not picked, refer to RC. If unreachable, proceed with vetting.');
    const first = tip();
    mouse(tile('No Answer'), 'mouseleave');
    mouse(tile('High Alert'), 'mouseenter');
    expect(tip()).toBeTruthy();
    expect(tip()).not.toBe(first);
    expect(document.querySelectorAll('.tile-tip')).toHaveLength(1);
    mouse(tile('High Alert'), 'mouseleave');
    await wait(120);
    expect(tip()).toBeUndefined();
    mouse(tile('High Alert'), 'mouseenter');
    expect(tip()).toBeUndefined();
    tile('High Alert').click();
    await wait();
    expect(tip()).toBeUndefined();
  });

  it('works with number keys and arrows, but only while it is open', async () => {
    btn().click(); key('ArrowRight'); expect(document.activeElement!.textContent).toBe('Swapped <72h');
    const go = (k: string) => { key(k); return document.activeElement!.textContent; };
    expect(['ArrowRight', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowUp'].map(go))
      .toEqual(['AON <30d', '2 Swaps/24h', 'Not Safaricom', 'Golden Number', 'High Alert', 'Golden Number']);
    expect(['ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowUp'].map(go)).toEqual(['Not Safaricom', '2 Swaps/24h', 'AON <30d', 'AON <30d']);
    key('Escape');
    expect([scrim().classList.contains('closing'), document.activeElement]).toEqual([true, btn()]);
    btn().click(); key('3'); await settle();
    expect(first()).toBe('Swap: Declined, calling no. AON <30d, call from agent');
    input('sw_name').focus();
    key('1');
    await settle();
    expect(btn().textContent).toBe('AON <30d');
  });

  it('closes on a click on the dimmed form, and when a field gets the focus', async () => {
    btn().click(); scrim().click(); await gone();
    btn().click(); input('sw_name').focus(); await gone();
  });

  it('opens again while it is closing', async () => {
    btn().click(); btn().click();
    expect(scrim().classList.contains('closing')).toBe(true);
    btn().click();
    await new Promise(r => setTimeout(r, 200));
    expect([scrim().hidden, scrim().classList.contains('closing')]).toEqual([false, false]);
  });

  it('wins over failed answers, and goes and comes back with Clear and Undo', async () => {
    failBtn('sw_name').click();
    btn().click(); tile('Whitelisted').click(); await settle();
    expect(first()).toBe('Swap: Declined, line to swap whitelisted, visit RC');
    document.getElementById('btnClear')!.click();
    expect(btn().textContent).toBe('Decline');
    await vi.waitFor(() => expect(actions()).toEqual(['Undo']));
    act('Undo');
    expect(btn().textContent).toBe('Whitelisted');
  });

  it('is kept per type, and hidden where there is nothing to pick', async () => {
    btn().click(); tile('Whitelisted').click(); await settle();
    openType('M-PESA Start Key');
    expect([btn().textContent, btn().hidden]).toEqual(['Decline', false]);
    btn().click();
    expect(tiles().map(b => b.textContent)).toEqual(['On Behalf', 'Not Active', 'Pooled', 'Fraud Location', '24h Auth Txn', 'Swapped <24h']);
    tile('On Behalf').click(); await settle();
    expect(first()).toBe('Start Key: DIY advised');
    openType('SIM Upgrade');
    expect(btn().hidden).toBe(true);
    openType('SIM Swap');
    expect(btn().textContent).toBe('Whitelisted');
  });

  it('shows the copied note once the panel has closed, and nothing when the reason is taken off', async () => {
    btn().click(); tile('Whitelisted').click(); await settle();
    await vi.waitFor(() => expect(message()).toBe('line to swap whitelisted, visit RC'));
    expect([document.body.classList.contains('declining'), document.querySelector('#msgLine .msg-title')!.textContent]).toEqual([false, 'Copied']);
    btn().click();
    expect(message()).toBe('');
    tile('Whitelisted').click(); await settle();
    await new Promise(r => setTimeout(r, 200));
    expect([btn().textContent, message()]).toEqual(['Decline', '']);
  });

  it('says so when the copy did not work', async () => {
    document.execCommand = () => false;
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => { throw new Error('no'); } } });
    btn().click(); tile('Roaming').click(); await settle();
    await vi.waitFor(() => expect(message()).toMatch(/^Could not copy/));
    expect(document.querySelector('#msgLine .msg-title')).toBeNull();
    expect(document.getElementById('btnCopy')!.classList.contains('done')).toBe(false);
    expect(btn().textContent).toBe('Roaming');
  });
});

describe('the Copy button', () => {
  const btn = () => document.getElementById('btnCopy')!;

  it('says Copied for a moment, and only when it was copied', async () => {
    setClipboard('');
    btn().click();
    await new Promise(r => setTimeout(r, 20));
    expect([btn().classList.contains('done'), message()]).toEqual([false, 'Nothing to copy']);
    answer('sw_name', 'JANE DOE');
    btn().click();
    await new Promise(r => setTimeout(r, 20));
    expect([btn().classList.contains('done'), btn().getAttribute('aria-label')]).toEqual([true, 'Copied']);
    await new Promise(r => setTimeout(r, 1550));
    expect([btn().classList.contains('done'), btn().getAttribute('aria-label')]).toEqual([false, 'Copy']);
  });

  it('copies the result, not words from a pasted note that no box shows', async () => {
    let copied = '';
    setClipboard('Swap: My own words\nName: JANE DOE\nID: 1234567', text => { copied = text; });
    (document.activeElement as HTMLElement).blur();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', code: 'KeyV', ctrlKey: true, shiftKey: true, bubbles: true }));
    await vi.waitFor(() => expect(input('sw_name').value).toBe('JANE DOE'));
    btn().click();
    await vi.waitFor(() => expect(copied).toContain('JANE DOE'));
    expect(copied).not.toContain('My own words');
  });

  it('is where Enter goes after the last question', () => {
    const last = [...document.querySelectorAll<HTMLInputElement>('#mainForm .mat-input')].at(-1)!;
    last.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(btn());
  });
});

describe('saved contacts in place of the questions', () => {
  const el = (id: string) => document.getElementById(id) as HTMLInputElement;
  const texts = (css: string) => [...document.querySelectorAll('#ctList ' + css)].map(b => b.textContent);
  const settle = () => new Promise(r => setTimeout(r, 25));
  const type = (id: string, value: string) => { el(id).value = value; el(id).dispatchEvent(new Event('input', { bubbles: true })); };
  const press = (id: string, key: string) => el(id).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  const pick = (name: string) => [...document.querySelectorAll<HTMLElement>('#ctList button')].find(b => (b.querySelector('b') ?? b).textContent === (name === 'New' ? 'New contact' : name))!.click();
  const go = async () => { el('ctDock').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); await settle(); };
  const pasteBtn2 = async (id: string, text: string) => { setClipboard(text, t => copied.push(t)); document.querySelector<HTMLElement>(`[data-paste="${id}"]`)!.click(); await settle(); };
  const saved = async () => (await chrome.storage.local.get('vpad.contacts') as Record<string, Record<string, { contacts: { name: string; phone: string; uses: number }[] }>>)['vpad.contacts']!.paybill_reversal!.contacts;
  const add = async (name: string, phone: string, code: string) => { pick('New'); type('ctName', name); type('ctPhone', phone); type('ctCode', code); await go(); };
  let copied: string[] = [];
  beforeEach(async () => {
    copied = [];
    setClipboard('', t => copied.push(t));
    if (document.body.classList.contains('contacts-mode')) openType('SIM Swap');
    openType('Paybill Reversal');
    await settle();
  });
  afterAll(() => openType('SIM Swap'));

  it('starts empty, and saves and copies in one go', async () => {
    expect([texts('b'), texts('button'), el('contactsView').hidden]).toEqual([['No contacts yet'], ['New contact'], false]);
    expect(texts('small')[0]!.replace('\u2060', '')).toBe('Save an organization’s name and phone. Then paste a customer’s M-PESA code to copy their reversal SMS.');
    pick('New');
    expect(el('ctDock').hidden).toBe(false);
    el('ctClose').click();
    expect(el('ctDock').hidden).toBe(true);
    await add('KPLC', '0700 000 001', 'tln4ab12cd');
    expect(copied).toEqual(['Jambo, kindly contact KPLC on 0700000001 for reversal request of transaction TLN4AB12CD. Thank you.']);
    expect([el('ctGoText').textContent, el('ctTitle').textContent, el('ctNumber').textContent, texts('.ct-rows b')]).toEqual(['Copied', 'KPLC', '0700000001', ['KPLC', 'New contact']]);
    expect(await saved()).toMatchObject([{ name: 'KPLC', phone: '0700000001', uses: 1 }]);
  });

  it('opens a contact with a click, and closes it with a second click or Escape', () => {
    pick('KPLC');
    expect([el('ctDock').hidden, document.activeElement!.id, document.querySelector('#ctList .sel b')!.textContent]).toEqual([false, 'ctCode', 'KPLC']);
    pick('KPLC');
    expect(el('ctDock').hidden).toBe(true);
    pick('New');
    pick('New');
    expect(el('ctDock').hidden).toBe(true);
    pick('KPLC');
    el('ctClose').click();
    expect(el('ctDock').hidden).toBe(true);
    pick('KPLC');
    press('ctCode', 'Escape');
    expect([el('ctDock').hidden, document.activeElement!.id]).toEqual([true, 'ctSearch']);
  });

  it('takes only the code out of a pasted SMS, and puts nothing in when it does not fit', async () => {
    pick('KPLC');
    await pasteBtn2('ctCode', 'TLN9XY34ZQ Confirmed. Ksh500.00 sent to SOME ORG for account 12');
    expect(el('ctCode').value).toBe('TLN9XY34ZQ');
    await pasteBtn2('ctCode', 'no code in here');
    expect([el('ctCode').value, message()]).toEqual(['TLN9XY34ZQ', 'No M-PESA code in what you copied']);
    pick('New');
    await pasteBtn2('ctPhone', 'hello');
    expect([el('ctPhone').value, message()]).toEqual(['', 'Not a phone number']);
    await pasteBtn2('ctPhone', '0700 000 002');
    expect([el('ctPhone').value, document.activeElement!.id]).toEqual(['0700000002', 'ctName']);
  });

  it('keeps a code that was not copied when switching, and drops one that was', async () => {
    await add('NCBA', '0700000002', 'TLN4AB12CE');
    pick('KPLC');
    expect(el('ctCode').value).toBe('');
    type('ctCode', 'TLN4AB12CF');
    pick('NCBA');
    expect(el('ctCode').value).toBe('TLN4AB12CF');
    await go();
    expect(copied.at(-1)).toContain('NCBA on 0700000002 for reversal request of transaction TLN4AB12CF');
  });

  it('asks before it replaces a saved number', async () => {
    await add('kplc', '0711111111', 'TLN4AB12CG');
    expect([copied, message()]).toEqual([[], 'Saved with 0700000001']);
    expect((await saved()).find(c => c.name === 'KPLC')!.phone).toBe('0700000001');
    act('Replace');
    await settle();
    expect(copied[0]).toContain('KPLC on 0711111111');
    expect((await saved()).map(c => [c.name, c.phone])).toEqual([['KPLC', '0711111111'], ['NCBA', '0700000002']]);
  });

  it('edits, and removes with Undo', async () => {
    pick('NCBA');
    el('ctEdit').click();
    type('ctPhone', '0700000003');
    await go();
    expect([el('ctNumber').textContent, message()]).toEqual(['0700000003', 'Saved']);
    el('ctEdit').click();
    type('ctName', 'KPLC');
    await go();
    expect([message(), (await saved()).length]).toEqual(['KPLC is already saved', 2]);
    el('ctRemove').click();
    await settle();
    expect([texts('.ct-rows b'), message()]).toEqual([['KPLC', 'New contact'], 'NCBA removed']);
    act('Undo');
    await settle();
    expect(texts('.ct-rows b')).toEqual(['KPLC', 'NCBA', 'New contact']);
  });

  it('searches with the keyboard, and offers to add what is not there', () => {
    type('ctSearch', '0700 000 003');
    expect(texts('.ct-rows b')).toEqual(['NCBA']);
    press('ctSearch', 'Enter');
    expect(el('ctTitle').textContent).toBe('NCBA');
    type('ctSearch', 'Zuku');
    expect(texts('b')).toEqual(['Add Zuku']);
    press('ctSearch', 'Enter');
    expect([el('ctTitle').textContent, el('ctName').value, document.activeElement!.id]).toEqual(['New contact', 'Zuku', 'ctPhone']);
  });

  it('empties the code for a new customer, but never the contacts', async () => {
    pick('KPLC');
    type('ctCode', 'TLN4AB12CH');
    call('711111111');
    expect(message()).toBe('Last Paybill Reversal not copied');
    post(V360_LINK, snap());
    await settle();
    expect([el('ctCode').value, el('ctDock').hidden, (await saved()).length]).toEqual(['', true, 2]);
  });

  it('counts a copied reversal as copied when the next customer calls', async () => {
    call('711111111');
    pick('KPLC');
    type('ctCode', 'TLN4AB12CM');
    await go();
    await settle();
    call('722222222');
    expect(message()).toBe('Cleared for the new caller');
  });

  it('takes the code out of an old note of this type', async () => {
    openType('SIM Swap');
    setClipboard('Paybill Reversal: Passed vetting.\nVetting: Passed\nCalling Number: 0712345678\nTransaction ID: TLN4AB12CJ\nAmount Paid: 500');
    (document.activeElement as HTMLElement).blur();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', code: 'KeyV', ctrlKey: true, shiftKey: true, bubbles: true }));
    await settle();
    expect(document.body.classList.contains('contacts-mode')).toBe(true);
    pick('KPLC');
    expect(el('ctCode').value).toBe('TLN4AB12CJ');
  });

  it('never says Copied when it was not', async () => {
    pick('KPLC');
    type('ctCode', 'TLN4AB12CK');
    const uses = (await saved())[0]!.uses;
    document.execCommand = () => false;
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => { throw new Error('no'); } } });
    await go();
    expect([el('ctGoText').textContent, message(), (await saved())[0]!.uses]).toEqual(['Copy Text', 'Could not copy. Try again.', uses]);
  });

  it('brings the questions and the footer back in other types', () => {
    openType('SIM Swap');
    expect([document.body.classList.contains('contacts-mode'), el('contactsView').hidden, !!input('sw_name')]).toEqual([false, true, true]);
  });
});

describe('quick notes in the panel', () => {
  const quick = (selector: string) => document.querySelector<HTMLElement>(`#quickNotes ${selector}`)!;
  const wait = () => new Promise(r => setTimeout(r, 20));

  it('opens from the lightning button, and Esc closes it without touching the vetting', async () => {
    input('sw_name').value = 'JANE';
    document.getElementById('quickMain')!.click();
    expect(document.getElementById('quickNotes')!.hidden).toBe(false);
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await vi.waitFor(() => expect(document.getElementById('quickNotes')!.hidden).toBe(true));
    expect(input('sw_name').value).toBe('JANE');
  });

  it('opens the Callpad from the clipboard', () => {
    document.getElementById('quickPad')!.click();
    expect(document.getElementById('callPadPopover')!.style.display).toBe('flex');
    document.getElementById('callPadOverlay')!.click();
    expect(document.getElementById('callPadPopover')!.style.display).toBe('none');
  });

  it('never saves the number or the PUK', async () => {
    const copied: string[] = [];
    setClipboard('', t => copied.push(t));
    const set = vi.spyOn(chrome.storage.local, 'set');
    document.getElementById('quickMain')!.click();
    quick('[aria-label="Copy Send PUK SMS"]').click();
    const [number, puk] = document.querySelectorAll<HTMLInputElement>('#quickNotes input');
    number!.value = '0700000001';
    puk!.value = '12345678';
    puk!.dispatchEvent(new Event('input', { bubbles: true }));
    quick('.qn-go').click();
    await wait();
    expect(copied).toEqual(['Jambo, your PUK number for 0700000001 is 12345678. Do not share your PIN or PUK with anyone. Thank you.']);
    document.getElementById('quickNotesOverlay')!.click();
    await wait();
    expect(JSON.stringify([set.mock.calls, { ...localStorage }])).not.toMatch(/0700000001|12345678/);
    set.mockRestore();
  });
});

describe('switching to another type', () => {
  const START = 'M-PESA Start Key';
  const el = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
  const field = () => el<HTMLInputElement>('#typeSheet input');
  const isOpen = () => el('#typeSheet').classList.contains('open');
  const type = (text: string) => { field().value = text; field().dispatchEvent(new Event('input', { bubbles: true })); };
  const key = (k: string) => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  const shown = () => [el('#typeTitle').textContent, ...[...document.querySelectorAll('#typeBar button')].map(b => `${b.textContent}${b.matches('.on, [aria-pressed="true"]') ? '*' : ''}`)];
  const copy = async () => {
    let note = '';
    setClipboard('', x => { note = x; });
    el('#btnCopy').click();
    await vi.waitFor(() => expect(note).not.toBe(''));
    return note;
  };
  beforeAll(() => vi.waitFor(() => expect(el('#quickNotes').hidden).toBe(true)));
  beforeEach(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    if (!input('sw_name')) openType('SIM Swap');
    el('#btnClear').click();
    call('711111111');
    el('#btnClear').click();
  });

  it('keeps the bar the same and says the full name of every type above the form', () => {
    expect(shown()).toEqual(['SIM Swap', 'SIM Swap*', 'Start Key', 'More']);
    el('#typeBar button:nth-child(2)').click();
    expect(shown()).toEqual(['M-PESA Start Key / Forgotten PIN', 'SIM Swap', 'Start Key*', 'More']);
    openType('PUK Retrieval');
    expect(shown()).toEqual(['PUK Retrieval', 'SIM Swap', 'Start Key', 'More*']);
  });

  it('opens with the cursor in the search, picks the best match with Enter and goes to the first empty field', () => {
    el('.type-more').click();
    expect([isOpen(), document.activeElement === field()]).toEqual([true, true]);
    type('blocked sim');
    const before = document.querySelectorAll('#typeSheet [role="option"]').length;
    expect(el('#typeSheet .hit').textContent).toBe('PUK');
    expect(document.querySelectorAll('#typeSheet [role="option"]')).toHaveLength(before);
    key('Enter');
    expect([isOpen(), el('#typeTitle').textContent, document.activeElement === input('puk_msisdn')]).toEqual([false, 'PUK Retrieval', true]);
  });

  it('never makes a type from a search, moves with the arrows, and Esc goes back to More', () => {
    el('.type-more').click();
    type('zzz');
    key('Enter');
    expect([isOpen(), el('.type-none').textContent, el('#typeTitle').textContent]).toEqual([true, 'No match', 'SIM Swap']);
    type('');
    key('ArrowDown'); key('ArrowDown');
    expect(el('#typeSheet .hit').textContent).toBe('M-PESA Reversal');
    key('ArrowRight');
    expect(el('#typeSheet .hit').textContent).toBe('Paybill Reversal');
    key('Escape');
    expect([isOpen(), document.activeElement === el('.type-more')]).toEqual([false, true]);
  });

  it('takes the answers of the customer along, and later changes too', () => {
    answer('sw_msisdn', '0700000001');
    answer('sw_name', 'JANE DOE');
    answer('sw_storo', '500');
    openType(START);
    expect([input('sk_msisdn').value, input('sk_name').value, input('sk_storo').value]).toEqual(['0700000001', 'JANE DOE', '500']);
    expect(box('sk_name').classList.contains('just-filled')).toBe(true);
    answer('sk_storo', '600');
    openType('Agent Reversal');
    openType('SIM Swap');
    expect([input('sw_storo').value, input('sw_name').value]).toEqual(['500', 'JANE DOE']);
    answer('sw_name', 'JANE ROE');
    openType(START);
    expect([input('sk_name').value, input('sk_storo').value]).toEqual(['JANE ROE', '600']);
    openType('SIM Upgrade');
    expect(input('upg_name').value).toBe('JANE ROE');
  });

  it('takes a failed answer along as failed', () => {
    answer('sw_storo', '500');
    failBtn('sw_storo').click();
    openType(START);
    expect([input('sk_storo').value, failed('sk_storo')]).toEqual(['500', true]);
  });

  it('does not refill what the agent emptied, and shares nothing about another line', () => {
    answer('sw_name', 'JANE DOE');
    openType(START);
    answer('sk_name', '');
    openType('SIM Swap');
    openType(START);
    expect(input('sk_name').value).toBe('');
    answer('sk_msisdn', '0700000002');
    openType('SIM Swap');
    answer('sw_msisdn', '0700000001');
    answer('sw_storo', '500');
    openType(START);
    expect(input('sk_storo').value).toBe('');
  });

  it('leaves a copied note as it was, and asks for no copy of a form that only came along', async () => {
    answer('sw_name', 'JANE DOE');
    await copy();
    openType(START);
    call('722222222');
    expect(message()).toBe('Cleared for the new caller');
    act('Undo');
    openType('PUK Retrieval');
    expect([input('puk_name').value, input('puk_callno').value]).toEqual(['', '722222222']);
  });

  it('gives an earlier customer nothing, and takes nothing from them', () => {
    answer('sw_name', 'JANE DOE');
    call('722222222');
    openType(START);
    expect(input('sk_name').value).toBe('');
    answer('sk_name', 'ANN ROE');
    openType('SIM Swap');
    expect(input('sw_name').value).toBe('JANE DOE');
  });

  it('makes a type from the menu, in its own group at the end', async () => {
    el('#menuItemNewType').click();
    el<HTMLInputElement>('.app-dialog-input').value = 'My own type';
    el('.app-dialog-btn-confirm').click();
    await vi.waitFor(() => expect(el('#typeTitle').textContent).toBe('My own type'));
    el('#btnBackEdit').click();
    expect(el('#typeSheet .type-pairs:last-child').textContent).toBe('My own type');
    openType('SIM Swap');
  });
});
