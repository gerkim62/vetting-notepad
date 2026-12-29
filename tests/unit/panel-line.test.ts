import { readFileSync } from 'node:fs';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { V360_CALLER, V360_SHOWN } from '../../src/lib/caller.js';
import { V360_LINK, readView360 } from '../../src/lib/view360.js';
import { view360Page, type PageOptions } from './view360-page.js';

/** The line in the form: offered from View 360, and asked for when it was left out of a copied note. */
let listener: (m: unknown, s: object, r: (x: unknown) => void) => void;
let copied: string[] = [];
const PAGE = 'https://www.view360.safaricom.co.ke/account-overview';
const LINE = '0711111111', OTHER = '0722222222';
const el = <T extends HTMLElement = HTMLElement>(q: string) => document.querySelector<T>(q)!;
const input = (id: string) => el<HTMLInputElement>(`#inp_${id}`);
const box = (id: string) => input(id).closest<HTMLElement>('.material-field')!;
const offer = (id: string) => box(id).querySelector<HTMLElement>('.said-btn')!;
const title = () => document.querySelector('#typeTitle')!.textContent;
const reminder = () => document.querySelector('#msgLine')!.textContent!.includes('Line is blank');
const act = () => [...document.querySelectorAll<HTMLElement>('#msgLine .msg-act')].find(b => b.textContent!.startsWith('Use'));
const settle = () => new Promise(r => setTimeout(r, 30));
const tell = (m: object) => listener(m, { id: 'me', url: PAGE, tab: { id: 7 } }, vi.fn());
let calls = 0;
const call = (number: string) => tell({ type: V360_CALLER, number, call: number && `c${++calls}` });
function open(o?: PageOptions) {
  const doc = document.implementation.createHTMLDocument();
  doc.body.innerHTML = view360Page(o);
  tell({ type: V360_LINK, snapshot: readView360(doc)! });
}
function answer(id: string, text: string) {
  input(id).focus();
  input(id).value = text;
  input(id).dispatchEvent(new Event('input', { bubbles: true }));
  input(id).blur();
}
function openType(name: string) {
  el('.type-more').click();
  [...document.querySelectorAll<HTMLElement>('#typeSheet [role="option"]')].find(o => o.title.startsWith(name))!.click();
}
const copy = async () => { el('#btnCopy').click(); await settle(); };
/** Answers enough for a note that says the vet passed. */
function pass() {
  if (!input('sw_name').value) answer('sw_name', 'JANE DOE');
  answer('sw_idnum', '01234567');
  answer('sw_yob', '1990');
  answer('sw_storo', '500');
  answer('sw_fuliza_limit', '1500.50');
}

beforeAll(async () => {
  document.body.innerHTML = new DOMParser().parseFromString(readFileSync('src/panel.html', 'utf8'), 'text/html').body.innerHTML;
  Element.prototype.scrollIntoView ??= () => {};
  window.matchMedia ??= vi.fn(() => ({ matches: false, addEventListener: vi.fn(), addListener: vi.fn() })) as never;
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
  Object.assign(chrome.runtime, { id: 'me', onMessage: { addListener: (l: typeof listener) => { listener = l; } } });
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText: async () => '', writeText: async (x: string) => { copied.push(x); } } });
  await import('../../src/panel.js');
  await vi.waitFor(() => expect(input('sw_name')).toBeTruthy(), { timeout: 5000 });
}, 30000);

beforeEach(async () => {
  call('');
  tell({ type: V360_SHOWN, idNumber: '' });
  if (title() !== 'SIM Swap') openType('SIM Swap');
  el('#btnClear').click();
  el('#msgLine .msg-close')?.click();
  await settle();
  copied = [];
});

describe('the line that is open in View 360', () => {
  it('waits in grey, and only Use puts it in', () => {
    expect([input('sw_msisdn').placeholder, offer('sw_msisdn').textContent]).toEqual(['', '']);
    open();
    expect([input('sw_msisdn').value, input('sw_msisdn').placeholder, offer('sw_msisdn').textContent]).toEqual(['', LINE, 'Use']);
    offer('sw_msisdn').click();
    expect([input('sw_msisdn').value, offer('sw_msisdn').textContent]).toEqual([LINE, '']);
  });

  it('is not offered over a number that was typed, and comes back when it is emptied', () => {
    open();
    answer('sw_msisdn', OTHER);
    expect(offer('sw_msisdn').textContent).toBe('');
    offer('sw_msisdn').click();
    expect(input('sw_msisdn').value).toBe(OTHER);
    answer('sw_msisdn', '');
    expect(offer('sw_msisdn').textContent).toBe('Use');
  });

  it('is offered in Start Key too, also when they call from it', () => {
    call('711111111');
    open();
    openType('M-PESA Start Key');
    expect([input('sk_msisdn').placeholder, offer('sk_msisdn').textContent]).toEqual([LINE, 'Use']);
  });

  it('is never the number they are calling from in a SIM Swap, which offers Upgrade instead', () => {
    call('711111111');
    open();
    expect([input('sw_msisdn').value, input('sw_msisdn').placeholder, offer('sw_msisdn').textContent]).toEqual(['', 'Caller’s line', 'SIM Upgrade']);
    expect(offer('sw_msisdn').dataset.tip).toContain('vet a SIM Upgrade');
    expect(offer('sw_msisdn').title).toBe('');
    answer('sw_simex', '89254021234567890123');
    const serial = input('sw_simex').value;
    offer('sw_msisdn').click();
    expect(title()).toContain('Upgrade');
    expect([input('upg_simex').value, input('upg_name').value]).toEqual([serial, "JANE O'DOE"]);
  });

  it('offers Upgrade when the calling number is typed as the line, also without View 360', () => {
    answer('sw_callno', OTHER);
    answer('sw_msisdn', OTHER.slice(0, -1));
    expect(offer('sw_msisdn').textContent).toBe('');
    // With or without the 0 in front.
    for (const same of [OTHER, OTHER.slice(1)]) {
      answer('sw_msisdn', same);
      expect([input('sw_msisdn').value, offer('sw_msisdn').textContent]).toEqual([same, 'SIM Upgrade']);
    }
    answer('sw_msisdn', LINE);
    expect(offer('sw_msisdn').textContent).toBe('');
    answer('sw_callno', LINE);
    expect(offer('sw_msisdn').textContent).toBe('SIM Upgrade');
    offer('sw_msisdn').click();
    expect(title()).toContain('Upgrade');
    expect(input('upg_callno').value).toBe(LINE);
  });

  it('never says so about two empty or unfinished numbers, or in Start Key', () => {
    for (const x of ['', '07']) {
      answer('sw_callno', x);
      answer('sw_msisdn', x);
      expect(offer('sw_msisdn').textContent).toBe('');
    }
    openType('M-PESA Start Key');
    answer('sk_callno', OTHER);
    answer('sk_msisdn', OTHER);
    expect(offer('sk_msisdn').textContent).toBe('');
  });

  it('follows the calling number', () => {
    open();
    expect(offer('sw_msisdn').textContent).toBe('Use');
    answer('sw_callno', LINE);
    expect(offer('sw_msisdn').textContent).toBe('SIM Upgrade');
    answer('sw_callno', OTHER);
    expect([offer('sw_msisdn').textContent, offer('sw_msisdn').dataset.tip]).toEqual(['Use', undefined]);
  });
});

describe('a copied note without its line', () => {
  it('asks for it, and one click adds it and copies again', async () => {
    open();
    pass();
    await copy();
    expect(copied).toHaveLength(1);
    expect(copied[0]).not.toContain(LINE);
    expect([reminder(), act()!.textContent, box('sw_msisdn').classList.contains('is-missing')]).toEqual([true, `Use ${LINE}`, true]);
    act()!.click();
    await settle();
    expect(copied).toHaveLength(2);
    expect(copied[1]).toContain(LINE);
    expect([reminder(), box('sw_msisdn').classList.contains('is-missing')]).toEqual([false, false]);
  });

  it('asks without a number to use when there is none, or when it is the calling number', async () => {
    pass();
    await copy();
    expect([reminder(), act()]).toEqual([true, undefined]);
    el('#btnClear').click();
    call('711111111');
    open();
    pass();
    await copy();
    expect([reminder(), act()]).toEqual([true, undefined]);
  });

  it('never says one number and puts in another', async () => {
    open();
    pass();
    await copy();
    expect(act()!.textContent).toBe(`Use ${LINE}`);
    answer('sw_callno', LINE);
    expect([reminder(), act()]).toEqual([true, undefined]);
    answer('sw_callno', OTHER);
    expect(act()!.textContent).toBe(`Use ${LINE}`);
    act()!.click();
    await settle();
    expect(input('sw_msisdn').value).toBe(LINE);
  });

  it('stays closed until the next copy', async () => {
    open();
    pass();
    await copy();
    el('#msgLine .msg-close').click();
    answer('sw_callno', LINE);
    expect(reminder()).toBe(false);
    await copy();
    expect(reminder()).toBe(true);
  });

  it('says nothing when the line is there, or when the vet did not pass', async () => {
    pass();
    answer('sw_msisdn', OTHER);
    await copy();
    expect(reminder()).toBe(false);
    answer('sw_msisdn', '');
    el('[data-status-btn][data-id="sw_name"]').click();
    await copy();
    expect([copied.length, reminder()]).toEqual([2, false]);
  });

  it.each([
    ['the line is typed', () => answer('sw_msisdn', OTHER)],
    ['the form is cleared', () => el('#btnClear').click()],
    ['another type is opened', () => openType('PUK Retrieval')]
  ])('stops when %s', async (_name, act2) => {
    pass();
    await copy();
    expect(reminder()).toBe(true);
    act2();
    await settle();
    expect(reminder()).toBe(false);
    if (title() !== 'SIM Swap') openType('SIM Swap');
    expect(box('sw_msisdn').classList.contains('is-missing')).toBe(false);
  });
});
