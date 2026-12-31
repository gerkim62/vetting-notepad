import { readFileSync } from 'node:fs';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/** The Paybill boxes in the panel: pasting, saving, and the SMS. */
let clipboard = '';
let copied: string[] = [];
const A = 'TLS1AB2CD3', B = 'TLS4EF5GH6', C = 'TLS7JK8LM9';
const el = <T extends HTMLElement = HTMLElement>(q: string) => document.querySelector<T>(q)!;
const box = (field: string) => el<HTMLInputElement>(`#ct-${field}`);
const chips = (field: string) => [...document.querySelectorAll<HTMLElement>(`[data-field="${field}"] .ct-chip`)].map(c => c.dataset.value);
const names = () => [...document.querySelectorAll('#ctList b')].map(b => b.textContent);
const meta = (field: string) => el(`[data-field="${field}"] .ct-meta`).textContent;
const said = () => (el('#msgLine').classList.contains('on') ? el('#msgLine .msg-text').textContent : '');
const act = (name: string) => [...document.querySelectorAll<HTMLElement>('#msgLine .msg-act')].find(b => b.textContent === name)!.click();
const settle = () => new Promise(r => setTimeout(r, 25));
const press = (field: string, key: string, more = {}) => box(field).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more }));
const type = (field: string, value: string) => { box(field).focus(); box(field).value = value; box(field).dispatchEvent(new Event('input', { bubbles: true })); };
const sms = (code: string, to: string) => `${code} Confirmed. Ksh500.00 sent to ${to} for account 0712345678 on 28/12/26 at 9:10 AM New M-PESA balance is Ksh1,540.00.`;
async function paste(field: string, text: string) {
  clipboard = text;
  el(field ? `#contactsView [data-paste="${field}"]` : '#btnContactPaste').click();
  await settle();
}
const copy = async () => { el('#btnCopy').click(); await settle(); };
function openType(name: string) {
  const main = [...document.querySelectorAll<HTMLElement>('#typeBar button')].find(b => b.textContent?.trim() === name);
  if (main) return main.click();
  el('.type-more').click();
  [...document.querySelectorAll<HTMLElement>('#typeSheet [role="option"]')].find(o => o.title.startsWith(name))!.click();
}
type Saved = { name: string; phones: string[]; phone: string; paybill: string; uses: number }[];
const saved = async () => (await chrome.storage.local.get('vpad.contacts') as Record<string, Record<string, { contacts: Saved }>>)['vpad.contacts']!.paybill_reversal!.contacts;
const pick = async (name: string) => { [...document.querySelectorAll<HTMLElement>('#ctList [data-contact]')].find(b => b.querySelector('b')!.textContent === name)!.click(); await settle(); };

beforeAll(async () => {
  document.body.innerHTML = new DOMParser().parseFromString(readFileSync('src/panel.html', 'utf8'), 'text/html').body.innerHTML;
  Element.prototype.scrollIntoView ??= () => {};
  window.matchMedia ??= vi.fn(() => ({ matches: false, addEventListener: vi.fn(), addListener: vi.fn() })) as never;
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText: async () => clipboard, writeText: async (x: string) => { copied.push(x); } } });
  await chrome.storage.local.set({ 'vpad.contacts': { paybill_reversal: { top: ['u'], day: '', contacts: [
    { id: 'u', name: 'Umeme Tokens', phone: '711000222', hue: 20, uses: 4 }, { id: 's', name: 'Shule Bora', phone: '0722000333', hue: 150, uses: 1 }
  ] } } });
  await import('../../src/panel.js');
  await vi.waitFor(() => expect(el('#inp_sw_name')).toBeTruthy(), { timeout: 5000 });
}, 30000);

beforeEach(async () => {
  openType('Paybill Reversal');
  el('#btnClear').click();
  el('#msgLine .msg-close')?.click();
  await settle();
  copied = [];
});

describe('the SMS', () => {
  it('needs no saving first, and asks for a reversal of every code', async () => {
    type('codes', A);
    type('org', 'Zuku');
    type('phones', '0711 000 555');
    expect(el('#ctSms').textContent).toContain(`reversal request of transaction ${A}.`);
    type('codes', B);
    type('codes', C);
    type('phones', '020 2720231');
    expect([chips('codes'), chips('phones'), meta('codes')]).toEqual([[A, B, C], ['0711000555', '0202720231'], '3']);
    await copy();
    expect(copied).toEqual([`Jambo, kindly contact Zuku on 0711000555 or 0202720231 for reversal request of transactions ${A}, ${B} and ${C}. Thank you.`]);
    // Copying saves the organization, so Zuku joins the book here without an explicit Save.
    expect([el('#btnCopy').classList.contains('done'), (await saved()).map(c => c.name)]).toEqual([true, ['Umeme Tokens', 'Shule Bora', 'Zuku']]);
  });

  it('only gives the contact when there is no code', async () => {
    await pick('Umeme Tokens');
    expect(el('#ctSms').textContent).toBe('Jambo, kindly contact Umeme Tokens on 0711000222 for assistance. Thank you.No M-PESA code · 75 characters · 1 SMS');
    await copy();
    expect(copied).toEqual(['Jambo, kindly contact Umeme Tokens on 0711000222 for assistance. Thank you.']);
    expect((await saved())[0]).toMatchObject({ uses: 5, phones: ['0711000222'], phone: '0711000222' });
  });

  it('never leaves out a code that is only half typed', async () => {
    await pick('Umeme Tokens');
    type('codes', 'TLS1AB');
    expect(document.body.classList.contains('sms-ready')).toBe(false);
    expect(el('#ctSms').textContent).toBe('Jambo, kindly contact Umeme Tokens on 0711000222 for reversal request of transaction code. Thank you.');
    await copy();
    expect([copied, said(), document.activeElement]).toEqual([[], 'Not an M-PESA code', box('codes')]);
    box('org').focus();
    await vi.waitFor(() => expect(meta('codes')).toBe('Not an M-PESA code'));
  });

  it('says what is missing, and goes there', async () => {
    await copy();
    expect([said(), document.activeElement]).toEqual(['Add the organization', box('org')]);
    type('org', 'Zuku');
    await copy();
    expect([said(), document.activeElement, copied]).toEqual(['Add a phone', box('phones'), []]);
  });

  it('never says Copied when it was not', async () => {
    await pick('Umeme Tokens');
    const old = navigator.clipboard;
    document.execCommand = () => false;
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async () => { throw new Error('no'); } } });
    await copy();
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: old });
    expect([said(), el('#btnCopy').classList.contains('done')]).toEqual(['Could not copy. Try again.', false]);
  });
});

describe('the paybill number', () => {
  const tog = () => document.querySelector<HTMLElement>('[data-field="paybill"] .ct-tog');

  it('is offered to the SMS only once there is one, and stays out until it is asked for', async () => {
    type('codes', A);
    type('org', 'Umeme Tokens');
    type('phones', '0711000222');
    await settle();
    expect(tog()).toBeNull();                                  // nothing to offer yet
    type('paybill', '247247');
    await settle();
    expect(tog()).not.toBeNull();
    expect(tog()!.getAttribute('aria-checked')).toBe('false');  // off, so the message is unchanged
    expect(el('#ctSms').textContent).toContain('contact Umeme Tokens on');
    expect(el('#ctSms').textContent).not.toContain('Paybill');
  });

  it('goes in and comes back out, and the number is kept either way', async () => {
    type('codes', A);
    type('org', 'Umeme Tokens');
    type('phones', '0711000222');
    type('paybill', '247247');
    await settle();
    tog()!.click();
    await settle();
    expect(tog()!.getAttribute('aria-checked')).toBe('true');
    expect(el('#ctSms').textContent).toContain('Umeme Tokens (Paybill 247247) on');
    tog()!.click();
    await settle();
    expect(el('#ctSms').textContent).toContain('contact Umeme Tokens on');
    expect(el('#ctSms').textContent).not.toContain('Paybill');
    expect(box('paybill').value).toBe('247247');               // the bracket went, the number did not
  });

  it('is copied as it reads, and the bracket leaves no trace behind it', async () => {
    type('codes', A);
    type('org', 'Umeme Tokens');
    type('phones', '0711000222');
    type('paybill', '247247');
    await settle();
    await copy();
    expect(copied[0]).toBe(`Jambo, kindly contact Umeme Tokens on 0711000222 for reversal request of transaction ${A}. Thank you.`);
    tog()!.click();
    await settle();
    await copy();
    expect(copied[1]).toBe(`Jambo, kindly contact Umeme Tokens (Paybill 247247) on 0711000222 for reversal request of transaction ${A}. Thank you.`);
  });
});

describe('pasting', () => {
  it('adds to what is there, and takes only that back', async () => {
    await paste('codes', A);
    await paste('codes', `${B}\n${C}`);
    expect([chips('codes'), said()]).toEqual([[A, B, C], 'Added 2 codes']);
    act('Undo');
    expect(chips('codes')).toEqual([A]);
    press('codes', 'z', { ctrlKey: true });
    expect(chips('codes')).toEqual([A, B, C]);
    await paste('codes', B);
    expect([chips('codes'), said()]).toEqual([[A, B, C], 'Already there']);
  });

  it('sorts one M-PESA message into every box', async () => {
    await paste('', sms(A, 'UMEME TOKENS'));
    expect([chips('codes'), box('org').value, chips('phones'), meta('org')]).toEqual([[A], 'Umeme Tokens', ['0711000222'], 'Saved']);
  });

  it('puts a phone or a paybill number in its own box, whichever box it was pasted in', async () => {
    await paste('codes', 'Tel: 0711 000 555 / +254 732 000 555');
    await paste('org', '505044');
    expect([chips('codes'), chips('phones'), box('org').value, box('paybill').value]).toEqual([[], ['0711000555', '0732000555'], '', '505044']);
    await paste('codes', 'hello there');
    expect(box('org').value).toBe('hello there');
    act('Undo');
    expect(box('org').value).toBe('');
    await paste('phones', '12');
    expect(said()).toBe('Not a phone number');
  });

  it('takes the code out of a copied note, and not the customer’s number', async () => {
    openType('SIM Swap');
    clipboard = `Paybill Reversal: Passed vetting.\nVetting: Passed\nCalling Number: 0712345678\nTransaction ID: ${A}\nAmount Paid: 500`;
    el<HTMLElement>(':focus')?.blur();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'v', code: 'KeyV', ctrlKey: true, shiftKey: true, bubbles: true }));
    await settle();
    expect([document.body.classList.contains('contacts-mode'), chips('codes'), chips('phones')]).toEqual([true, [A], []]);
  });

  it('keeps Clear at the bottom, as Paste is at the top', () => {
    expect([el('#btnContactPaste').hidden, el('#btnPaste').style.display]).toEqual([false, 'none']);
    openType('SIM Swap');
    expect([el('#btnContactPaste').hidden, el('#contactsView').hidden]).toEqual([true, true]);
  });
});

describe('typing', () => {
  it('goes back into the last value with Backspace, and to the next box with Enter', () => {
    type('phones', '0711000555');
    press('phones', 'Backspace');
    expect([chips('phones'), box('phones').value]).toEqual([[], '071100055']);
    type('phones', '100');
    press('phones', 'Enter');
    expect([chips('phones'), box('phones').value, document.activeElement]).toEqual([['100'], '', box('phones')]);
    press('phones', 'Enter');
    expect(document.activeElement).toBe(box('paybill'));
    press('paybill', 'Enter');
    expect(document.activeElement).toBe(el('#btnCopy'));
  });

  it('finds a saved organization by name, phone or paybill, with the keyboard', async () => {
    type('org', 'shu');
    expect(names()).toEqual(['Shule Bora']);
    press('org', 'Enter');
    expect([box('org').value, chips('phones'), document.activeElement]).toEqual(['Shule Bora', ['0722000333'], box('codes')]);
    type('org', '0711');
    expect([chips('phones'), names()]).toEqual([[], ['Umeme Tokens', 'Zuku']]);
    press('org', 'Enter');
    expect([box('org').value, chips('phones')]).toEqual(['Umeme Tokens', ['0711000222']]);
  });

  it('removes one value with ×, and Undo puts it back', () => {
    type('phones', '0711000555');
    type('phones', '0732000555');
    el('[data-chip="0711000555"]').click();
    expect([chips('phones'), said()]).toEqual([['0732000555'], '0711000555 removed']);
    act('Undo');
    expect(chips('phones')).toEqual(['0711000555', '0732000555']);
  });
});

describe('the pinned search', () => {
  const peek = () => el<HTMLInputElement>('#ct-peek');
  const tight = () => el('#contactsView').classList.contains('is-tight');

  it('is the Organization box again, so it finds by name, paybill or phone alike', async () => {
    type('peek', 'Shule');
    await settle();
    expect(box('org').value).toBe('Shule');       // one box, not two
    expect(names()).toEqual(['Shule Bora']);
    type('peek', '711000222');
    await settle();
    expect(names()).toEqual(['Umeme Tokens']);    // a phone finds it too
  });

  it('carries the name once one is picked', async () => {
    type('org', 'Umeme Tokens');
    await settle();
    expect(peek().value).toBe('Umeme Tokens');
  });

  it('stays out of the way while every box is on screen', () => {
    expect(tight()).toBe(false);
  });
});

describe('saved organizations', () => {
  const save = async (act = 'old') => { el(`[data-save="${act}"]`).click(); await settle(); };

  it('are saved without a code, changed, and taken back', async () => {
    type('org', 'Maji Safi');
    type('phones', '0709000444');
    type('paybill', '505044');
    await save();
    expect([said(), meta('org'), (await saved()).at(-1)]).toEqual(['Saved', 'Saved', expect.objectContaining({ name: 'Maji Safi', phones: ['0709000444'], paybill: '505044' })]);
    type('phones', '0732000444');
    expect(meta('org')).toBe('Update');
    await save();
    expect((await saved()).at(-1)!.phones).toEqual(['0709000444', '0732000444']);
    act('Undo');
    await settle();
    expect((await saved()).at(-1)!.phones).toEqual(['0709000444']);
  });

  it('say which boxes were filled for you, and wait on the code', async () => {
    await pick('Umeme Tokens');
    const filled = [...document.querySelectorAll('#contactsView .ct-filled')]
      .map(e => e.querySelector('input')?.id);
    expect(filled).toContain('ct-org');
    expect(filled).toContain('ct-phones');
    // Everything it could know is filled, so it waits on the one thing it cannot.
    expect(document.activeElement).toBe(box('codes'));
  });

  it('goes to Copy instead when the code is already there', async () => {
    type('codes', A);
    await settle();
    await pick('Umeme Tokens');
    expect(document.activeElement).toBe(el('#btnCopy'));
  });

  it('are renamed, or kept beside a new one', async () => {
    await pick('Maji Safi');
    type('org', 'Maji Safi Water');
    expect([meta('org'), chips('phones')]).toEqual(['RenameSave new', ['0709000444']]);
    await save();
    expect([said(), (await saved()).map(c => c.name)]).toEqual(['Renamed', ['Umeme Tokens', 'Shule Bora', 'Zuku', 'Maji Safi Water']]);
    type('org', 'Maji Safi Pipes');
    await save('new');
    expect((await saved()).map(c => c.name)).toEqual(['Umeme Tokens', 'Shule Bora', 'Zuku', 'Maji Safi Water', 'Maji Safi Pipes']);
  });

  it('are removed with Undo', async () => {
    const id = document.querySelector<HTMLElement>('#ctList [data-remove]')!;
    id.click();
    await settle();
    expect([said(), (await saved()).length]).toEqual(['Umeme Tokens removed', 4]);
    act('Undo');
    await settle();
    expect([names()[0], (await saved()).length]).toEqual(['Umeme Tokens', 5]);
  });
});

describe('with other types', () => {
  it('keeps what was typed while another type is open', () => {
    type('codes', A);
    type('org', 'Half typed');
    type('phones', '07110');
    openType('SIM Swap');
    openType('Paybill Reversal');
    expect([chips('codes'), box('org').value, box('phones').value]).toEqual([[A], 'Half typed', '07110']);
  });

  it('brings the codes of an M-PESA Reversal along, and never brings back one that was removed', async () => {
    openType('M-PESA Reversal');
    const id = el<HTMLInputElement>('#inp_rev_tid');
    id.value = `${A} & ${B}`;
    id.dispatchEvent(new Event('input', { bubbles: true }));
    openType('Paybill Reversal');
    await settle();
    expect([chips('codes'), document.activeElement]).toEqual([[A, B], box('org')]);
    el(`[data-chip="${A}"]`).click();
    openType('M-PESA Reversal');
    openType('Paybill Reversal');
    expect(chips('codes')).toEqual([B]);
  });

  it('is emptied by Clear, and Undo brings it back', async () => {
    type('codes', A);
    await pick('Umeme Tokens');
    el('#btnClear').click();
    await settle();
    expect([chips('codes'), box('org').value, chips('phones')]).toEqual([[], '', []]);
    act('Undo');
    await settle();
    expect([chips('codes'), box('org').value, chips('phones')]).toEqual([[A], 'Umeme Tokens', ['0711000222']]);
  });
});
