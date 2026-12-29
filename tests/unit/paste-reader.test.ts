import { readFileSync } from 'node:fs';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { findParts } from '../../src/lib/contact-draft.js';
import { contactPhone } from '../../src/lib/contacts.js';
import { phonesIn } from '../../src/lib/pick.js';

/**
 * The three known faults of the Paste reader, as they are seen by the agent.
 * These tests fail until the reader is corrected. Each one says where the fault is.
 */

describe('what the Paste reader takes out of a short fragment', () => {
  // Fault 1: contact-draft.ts:50. `isPlain` asks for no phone, so a name beside a phone is lost.
  it('keeps the name when a name and a phone are copied together', () => {
    expect(findParts('KPLC PREPAID 0703070707')).toEqual({ codes: [], phones: ['0703070707'], paybill: '', org: 'KPLC PREPAID' });
    expect(findParts('KPLC Prepaid: 0703070707').org).toBe('KPLC Prepaid');
    expect(findParts('Zuku 0711 000 555 / 0732 000 555')).toEqual({ codes: [], phones: ['0711000555', '0732000555'], paybill: '', org: 'Zuku' });
  });

  // Fault 2: contact-draft.ts:47. The number is read after "pay bill" and "business" only, not after "till".
  it('reads a till, store or agent number as the number, and not as the organization', () => {
    expect(findParts('Till 123456')).toEqual({ codes: [], phones: [], paybill: '123456', org: '' });
    expect(findParts('Till No 123456').paybill).toBe('123456');
    expect(findParts('TILL 8012345').paybill).toBe('8012345');
    expect(findParts('Store No 505044').paybill).toBe('505044');
    expect(findParts('Maji Safi Till 505044')).toEqual({ codes: [], phones: [], paybill: '505044', org: 'Maji Safi' });
  });

  // Fault 3: pick.ts:25. `phonesIn` asks for 254 or 0 in front; contacts.ts:37 puts the 0 back, but only in the Phones box.
  it('puts back the first 0 of a phone number that was copied without it', () => {
    expect(findParts('711087000')).toEqual({ codes: [], phones: ['0711087000'], paybill: '', org: '' });
    expect(findParts('711 087 000').phones).toEqual(['0711087000']);
    // The two readers must agree about one number on its own.
    expect(findParts('711087000').phones).toEqual([contactPhone('711087000')]);
  });
});

/**
 * Found later, from the recorded View 360 pages: the row the page really shows is
 * "CODE Type - Name", which no parser here knows. The code is taken and the name is lost.
 * This is a fourth fault, not one of the three above.
 */
describe('a transaction row copied from the View 360 list', () => {
  it('takes the name after the dash, as well as the code', () => {
    expect(findParts('TLS1AB2CD3 Send Money - Jane Sample Mwangi')).toEqual({ codes: ['TLS1AB2CD3'], phones: [], paybill: '', org: 'Jane Sample Mwangi' });
    expect(findParts('TLS4EF5GH6 Customer Merchant Payment - Corner Lounge And Grill').org).toBe('Corner Lounge And Grill');
    expect(findParts('TLS1AB2CD3 Pay Bill - Maji Safi Water').org).toBe('Maji Safi Water');
  });
  it('still takes the code alone when the row has no name', () => {
    expect(findParts('TLS1AB2CD3 Lipa na KCB')).toEqual({ codes: ['TLS1AB2CD3'], phones: [], paybill: '', org: '' });
  });
});

describe('what the Paste reader must not change', () => {
  const sms = 'TLS1AB2CD3 Confirmed. Ksh1,900.00 sent to UMEME TOKENS for account 0712345678 on 28/12/26 at 9:10 AM. New M-PESA balance is Ksh1,540.00.';
  const row = 'UJ60396QNL 06/10/2026 07:30:00 Pay Bill 400200 - Co-operative Bank Money Transfer Completed KES -3,000.00';

  it('still reads an M-PESA message and a View 360 transaction row', () => {
    expect(findParts(sms)).toEqual({ codes: ['TLS1AB2CD3'], phones: [], paybill: '', org: 'UMEME TOKENS' });
    expect(findParts(row)).toEqual({ codes: ['UJ60396QNL'], phones: [], paybill: '400200', org: 'Co-operative Bank Money Transfer' });
    expect(findParts('123456 - CORNER AGENT')).toEqual({ codes: [], phones: [], paybill: '123456', org: 'CORNER AGENT' });
  });

  it('still makes a phone number of nothing that only looks like one', () => {
    // A SIM serial, an IMSI, an ID number and a USSD string are not phone numbers.
    for (const text of ['89254021000000001234', '639020123456789', '12345678', 'Caller Notifier (**62*0722188188#)']) {
      expect(findParts(text).phones).toEqual([]);
    }
    // A number in a line of SAKA text is not the organization's till number.
    expect(findParts("Confirm the customer's Till Number 123456 before you process the reversal.").paybill).toBe('');
    // The scanner itself stays strict, because every form uses it.
    expect(phonesIn('711087000')).toEqual([]);
    expect(phonesIn('Amount 123456789')).toEqual([]);
  });

  it('still leaves a name with a number in it alone when there is nothing else to take', () => {
    expect(findParts('Shop 4 Nairobi').org).toBe('Shop 4 Nairobi');
    expect(findParts('NAIVAS SUPERMARKET 505044').org).toBe('NAIVAS SUPERMARKET 505044');
  });
});

/** The same three faults in the panel, where the SMS goes to the customer. */
describe('the Paybill screen', () => {
  let clipboard = '';
  let copied: string[] = [];
  const el = <T extends HTMLElement = HTMLElement>(q: string) => document.querySelector<T>(q)!;
  const box = (field: string) => el<HTMLInputElement>(`#ct-${field}`);
  const chips = (field: string) => [...document.querySelectorAll<HTMLElement>(`[data-field="${field}"] .ct-chip`)].map(c => c.dataset.value);
  const settle = () => new Promise(r => setTimeout(r, 25));
  const type = (field: string, value: string) => { box(field).focus(); box(field).value = value; box(field).dispatchEvent(new Event('input', { bubbles: true })); };
  async function paste(field: string, text: string) {
    clipboard = text;
    el(field ? `#contactsView [data-paste="${field}"]` : '#btnContactPaste').click();
    await settle();
  }
  function openType(name: string) {
    const main = [...document.querySelectorAll<HTMLElement>('#typeBar button')].find(b => b.textContent?.trim() === name);
    if (main) return main.click();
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
    await vi.waitFor(() => expect(el('#inp_sw_name')).toBeTruthy(), { timeout: 5000 });
  }, 30000);

  beforeEach(async () => {
    openType('Paybill Reversal');
    el('#btnClear').click();
    el('#msgLine .msg-close')?.click();
    await settle();
    copied = [];
  });

  it('never makes an organization of a till number, because the SMS says the name to the customer', async () => {
    await paste('', 'Till 123456');
    expect([box('org').value, box('paybill').value]).toEqual(['', '123456']);
    type('phones', '0711000555');
    await settle();
    expect(el('#ctSms').textContent).not.toContain('contact Till 123456');
  });

  it('takes the name and the phone of one fragment into their two boxes', async () => {
    await paste('', 'KPLC PREPAID 0703070707');
    expect([box('org').value, chips('phones')]).toEqual(['KPLC PREPAID', ['0703070707']]);
  });

  it('reads a phone number without its first 0 with the top Paste, as the Phones box does', async () => {
    await paste('phones', '711087000');
    const inBox = chips('phones');
    el('#btnClear').click();
    await settle();
    await paste('', '711087000');
    expect([chips('phones'), inBox]).toEqual([['0711087000'], ['0711087000']]);
  });
});
