import { readFileSync } from 'node:fs';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/** Pasting in the form, taking it back, and what is said about a note with blanks. */
let clipboard = '';
let copied: string[] = [];
const el = <T extends HTMLElement = HTMLElement>(q: string) => document.querySelector<T>(q)!;
const input = (id: string) => el<HTMLInputElement>(`#inp_${id}`);
const values = (...ids: string[]) => ids.map(id => input(id).value);
const said = () => el('#msgLine').querySelector('.msg-title, .msg-text')?.parentElement?.textContent ?? '';
const act = (name: string) => [...document.querySelectorAll<HTMLElement>('#msgLine .msg-act')].find(b => b.textContent === name)!.click();
const settle = () => new Promise(r => setTimeout(r, 20));
const sms = (code: string, amount: string, to: string, time = '9:10') =>
  `${code} Confirmed. Ksh${amount} sent to ${to} on 28/12/26 at ${time} AM. New M-PESA balance is Ksh1,540.00.`;
async function paste(id: string, text: string) {
  clipboard = text;
  el(`.paste-btn[data-paste-id="${id}"]`).click();
  await settle();
}
function press(id: string, key: string) {
  input(id).dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey: true, bubbles: true, cancelable: true }));
}
function openType(name: string) {
  el('.type-more').click();
  [...document.querySelectorAll<HTMLElement>('#typeSheet [role="option"]')].find(o => o.title.startsWith(name))!.click();
}

beforeAll(async () => {
  document.body.innerHTML = new DOMParser().parseFromString(readFileSync('src/panel.html', 'utf8'), 'text/html').body.innerHTML;
  Element.prototype.scrollIntoView ??= () => {};
  window.matchMedia ??= vi.fn(() => ({ matches: false, addEventListener: vi.fn(), addListener: vi.fn() })) as never;
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText: async () => clipboard, writeText: async (x: string) => { copied.push(x); } } });
  await import('../../src/panel.js');
  await vi.waitFor(() => expect(input('sw_name')).toBeTruthy(), { timeout: 5000 });
}, 30000);

const start = async (name: string) => {
  openType(name);
  el('#btnClear').click();
  el('#msgLine .msg-close')?.click();
  await settle();
  copied = [];
};

describe('pasting over an answer', () => {
  beforeEach(() => start('SIM Swap'));

  it('says what it replaced, and takes it back', async () => {
    await paste('sw_idnum', '12345678');
    expect(said()).toBe('');
    await paste('sw_idnum', '87654321');
    expect(said()).toContain('Replaced 12345678');
    act('Undo');
    expect(input('sw_idnum').value).toBe('12345678');
  });
  it('is one Ctrl+Z, which leaves the other boxes alone', async () => {
    await paste('sw_msisdn', '0711111111');
    await paste('sw_idnum', '12345678');
    await paste('sw_idnum', '87654321');
    press('sw_idnum', 'z');
    expect(values('sw_idnum', 'sw_msisdn')).toEqual(['12345678', '0711111111']);
    press('sw_idnum', 'z');
    press('sw_idnum', 'z');
    expect(values('sw_idnum', 'sw_msisdn')).toEqual(['', '0711111111']);
  });
  it('puts two copied numbers in the two boxes of a pair, and picks one out of a few words', async () => {
    await paste('sw_fdn1', '0722000111, 0733000222');
    expect(values('sw_fdn1', 'sw_fdn2')).toEqual(['0722000111', '0733000222']);
    await paste('sw_msisdn', 'Tel: 0711 111 111');
    expect(input('sw_msisdn').value).toBe('0711111111');
    await paste('sw_callno', '0722000111, 0733000222');
    expect(input('sw_callno').value).toBe('');
  });
  it('does not call the start of a SIM serial something that was replaced', async () => {
    await paste('sw_simex', '89254021000000001234');
    expect(said()).toBe('');
  });
});

describe('M-PESA Reversal', () => {
  beforeEach(() => start('M-PESA Reversal'));
  const ids = ['rev_tid', 'rev_amount', 'rev_recipient', 'rev_date_time'];

  it('is filled by one message, and a second one is added to it', async () => {
    await paste('rev_amount', sms('TLS1AB2CD3', '500.00', 'JOHN SAMPLE 0722000111'));
    const first = ['TLS1AB2CD3', '500.00', '0722000111 - JOHN SAMPLE', '28/12/26 9:10 AM'];
    expect([values(...ids), said()]).toEqual([first, expect.stringContaining('Filled 5 boxes')]);
    await paste('rev_tid', sms('TLS4EF5GH6', '900.00', 'MARY EXAMPLE 0733000222', '9:14'));
    expect(values('rev_tid', 'rev_amount')).toEqual(['TLS1AB2CD3 & TLS4EF5GH6', '500.00 & 900.00']);
    expect([said(), el('#cnt_rev_tid').textContent]).toEqual([expect.stringContaining('Added to 4 boxes'), '2 codes']);
    act('Undo');
    expect(values(...ids)).toEqual(first);
  });
  it('does the same with Ctrl+V', async () => {
    const e = Object.assign(new Event('paste', { bubbles: true, cancelable: true }), { clipboardData: { getData: () => sms('TLS1AB2CD3', '500.00', 'JOHN SAMPLE 0722000111') } });
    input('rev_tid').dispatchEvent(e);
    expect([e.defaultPrevented, ...values('rev_tid', 'rev_amount')]).toEqual([true, 'TLS1AB2CD3', '500.00']);
  });
  it('asks before a phone number goes in the code box, and writes codes in capitals', async () => {
    await paste('rev_tid', '0722000111');
    expect(input('rev_tid').value).toBe('');
    input('rev_tid').value = 'tls1ab2cd3';
    input('rev_tid').dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
    expect(input('rev_tid').value).toBe('TLS1AB2CD3');
  });
  it('says how many boxes are blank in a copied note, but not when it is only advice', async () => {
    await paste('rev_tid', 'TLS1AB2CD3');
    el('#btnCopy').click();
    await settle();
    expect([copied.length, said()]).toEqual([1, expect.stringContaining('6 boxes are blank')]);
    act('Go there');
    expect(document.activeElement).toBe(input('rev_callno'));
    el<HTMLElement>('.diy-chip').click();
    await settle();
    el('#msgLine .msg-close')?.click();
    el('#btnCopy').click();
    await settle();
    expect(said()).not.toContain('blank');
  });
});

it('keeps the lines of a longer text, and adds to it', async () => {
  await start('General');
  await paste('gen_query', 'First line\r\nSecond line');
  await paste('gen_query', 'Third');
  expect(input('gen_query').value).toBe('First line\nSecond line\nThird');
});

it('gives a removed item back, with its pair', async () => {
  await start('SIM Swap');
  el('#menuItemEditType').click();
  const row = (id: string) => el(`#editView .edit-item-group[data-id="${id}"]`);
  const order = () => [...document.querySelectorAll<HTMLElement>('#editView .edit-item-group')].map(e => e.dataset.id);
  const before = order();
  row('sw_fdn1').querySelector<HTMLElement>('[data-del]')!.click();
  expect([order().includes('sw_fdn1'), row('sw_fdn2').classList.contains('is-tied'), said()]).toEqual([false, false, expect.stringContaining('FDN 1 removed')]);
  act('Undo');
  expect([order(), row('sw_fdn2').classList.contains('is-tied')]).toEqual([before, true]);
  el('#btnBackEdit').click();
});
