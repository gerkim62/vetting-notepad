import { describe, expect, it } from 'vitest';
import config from '../../src/safaricom-vetting-config.json';
import { attachFieldUndo } from '../../src/lib/field-undo.js';
import { lengthState } from '../../src/lib/field-length.js';
import { fillFromMpesa } from '../../src/lib/mpesa-fill.js';
import { readMpesaSms } from '../../src/lib/mpesa-sms.js';
import { parseMpesaTxnText, parseVettingText } from '../../src/lib/parser.js';
import { pasteProblem } from '../../src/lib/paste-check.js';
import { codesIn, phonesIn } from '../../src/lib/pick.js';
import { upgradeTypes } from '../../src/lib/config-upgrade.js';
import type { VettingField, VettingType } from '../../src/types/index.js';

const TYPES = config.types as unknown as VettingType[];
const fieldsOf = (id: string): VettingField[] => { const t = TYPES.find(x => x.id === id)!; return [...t.required, ...t.optional]; };
const sms = (code: string, amount: string, to: string, time = '9:10') =>
  `${code} Confirmed. Ksh${amount} sent to ${to} on 28/12/26 at ${time} AM. New M-PESA balance is Ksh1,540.00. Transaction cost, Ksh7.00.`;

describe('codes and phone numbers in a text', () => {
  it('finds every code once', () => {
    expect(codesIn('TLS1AB2CD3, tls4ef5gh6\nTLS1AB2CD3')).toEqual(['TLS1AB2CD3', 'TLS4EF5GH6']);
    expect(codesIn('code is tls1ab2cd3')).toEqual(['TLS1AB2CD3']);
    expect(codesIn('rabcdefghj')).toEqual(['RABCDEFGHJ']);
    expect(codesIn('The registered customer 0722000111')).toEqual([]);
  });
  it('finds phone numbers however they are written, and nothing that only looks like one', () => {
    expect(phonesIn('Tel: 0711 031 000 / +254 732-131-000')).toEqual(['0711031000', '0732131000']);
    expect(phonesIn('0722000111, 254722000111')).toEqual(['0722000111']);
    expect(phonesIn('020 2222222')).toEqual(['0202222222']);
    expect(phonesIn('25411****402 and 8925402100000000123')).toEqual([]);
    expect(phonesIn('0722000111\n0733000222')).toEqual(['0722000111', '0733000222']);
  });
});

describe('M-PESA messages', () => {
  it.each([
    [sms('TLS1AB2CD3', '500.00', 'JOHN SAMPLE 0722000111'), ['TLS1AB2CD3', '500.00', '0722000111 - JOHN SAMPLE', '28/12/26 9:10 AM', 'Send Money']],
    ['TLS1AB2CD3 Confirmed. Ksh70.00 paid to CORNER SHOP LTD. on 28/12/26 at 9:10 AM.New M-PESA balance is Ksh10.00.', ['TLS1AB2CD3', '70.00', 'CORNER SHOP LTD', '28/12/26 9:10 AM', 'Buy Goods']],
    [sms('TLS1AB2CD3', '1,900.00', 'UMEME TOKENS for account 0712345678'), ['TLS1AB2CD3', '1,900.00', 'UMEME TOKENS', '28/12/26 9:10 AM', 'Pay Bill']],
    ['TLS1AB2CD3 confirmed.You bought Ksh100.00 of airtime for 0722000111 on 28/12/26 at 9:10 AM.', ['TLS1AB2CD3', '100.00', '0722000111', '28/12/26 9:10 AM', 'Airtime']],
    ['TLS1AB2CD3 Confirmed.on 28/12/26 at 9:10 AM Withdraw Ksh500.00 from 123456 - CORNER AGENT New M-PESA balance is Ksh10.00.', ['TLS1AB2CD3', '500.00', '123456 - CORNER AGENT', '28/12/26 9:10 AM', 'Withdrawal']]
  ])('reads %s', (text, want) => {
    const [t] = readMpesaSms(text);
    expect([t!.tid, t!.amount, t!.otherParty, t!.dateTime, t!.type]).toEqual(want);
  });
  it('leaves out money that came in, and text without a message', () => {
    expect(readMpesaSms('TLS1AB2CD3 Confirmed.You have received Ksh500.00 from JOHN SAMPLE 0722000111 on 28/12/26 at 9:10 AM')).toEqual([]);
    expect(readMpesaSms('He sent Ksh500 yesterday')).toEqual([]);
  });
});

describe('filling a form from M-PESA messages', () => {
  const fields = fieldsOf('reversal');
  const paste = (text: string, id: string, values: Record<string, string> = {}) =>
    fillFromMpesa(fields, values, fields.find(f => f.id === id)!, parseMpesaTxnText(text)!);
  const first = { rev_tid: 'TLS1AB2CD3', rev_amount: '500.00', rev_recipient: '0722000111 - JOHN SAMPLE', rev_date_time: '28/12/26 9:10 AM', rev_type: 'Send Money' };

  it('fills every box it has an answer for, and leaves the others', () => {
    expect(paste(sms('TLS1AB2CD3', '500.00', 'JOHN SAMPLE 0722000111'), 'rev_amount', { rev_sender_name: 'JANE DOE' })).toEqual({ changes: first, left: 0 });
  });
  it('keeps what is there, except in the box that was pasted in', () => {
    const { changes } = paste(sms('TLS1AB2CD3', '500.00', 'JOHN SAMPLE 0722000111'), 'rev_amount', { rev_amount: '50', rev_recipient: 'John' });
    expect([changes.rev_amount, changes.rev_recipient]).toEqual(['500.00', undefined]);
  });
  it('adds another transaction to the first, and nothing twice', () => {
    const { changes } = paste(sms('TLS4EF5GH6', '500.00', 'JOHN SAMPLE 0722000111', '9:14'), 'rev_tid', first);
    expect(changes).toEqual({ rev_tid: 'TLS1AB2CD3 & TLS4EF5GH6', rev_amount: '500.00 & 500.00', rev_date_time: '28/12/26 9:10 AM & 28/12/26 9:14 AM' });
    expect(paste(sms('TLS1AB2CD3', '500.00', 'JOHN SAMPLE 0722000111'), 'rev_tid', first).changes).toEqual({});
  });
  it('takes only the first of a long statement, and says how many it left', () => {
    const rows = [1, 2, 3, 4, 5].map(n => `UJ6039${n}QNL 06/10/2026 07:30:00 Pay Bill 400200 - Some Bank Completed KES -3,000.00`).join('\n');
    const { changes, left } = paste(rows, 'rev_tid');
    expect([changes.rev_tid, left]).toEqual(['UJ60391QNL', 4]);
  });
  it('reads a note with two transactions back', () => {
    const { values } = parseVettingText('Reversal\nTXN ID: TLS1AB2CD3 & TLS4EF5GH6\nAmount: 500.00 & 1,900.00\nDate & Time: 28/12/26 9:10 AM & 28/12/26 9:14 AM', TYPES);
    expect([values.rev_tid, values.rev_amount, values.rev_date_time]).toEqual(['TLS1AB2CD3 & TLS4EF5GH6', '500.00 & 1,900.00', '28/12/26 9:10 AM & 28/12/26 9:14 AM']);
  });
});

it('stops text that is no answer for the box', () => {
  const message = sms('TLS1AB2CD3', '500.00', 'JOHN SAMPLE 0722000111');
  expect(pasteProblem({ kind: 'txn' }, '0722000111')).toBe('Not an M-PESA code');
  expect(pasteProblem({ kind: 'money' }, message)).toBe('Not an amount');
  expect(pasteProblem({ kind: 'name' }, message)).toBe('Not a name');
  expect(pasteProblem({}, message)).toBe('Too long for this');
  expect(pasteProblem({ multiline: true }, message)).toBe('');
});

it('counts each code on its own', () => {
  const it_ = { kind: 'txn', len: 10 } as const;
  expect(['TLS1AB2CD3', 'TLS1AB2CD3, TLS4', 'TLS1AB2CD3 & TLS4EF5GH6', 'TLS1AB2CD3TLS4', ''].map(v => lengthState(it_, v))).toEqual(['ok', 'short', 'ok', 'over', 'none']);
});

it('gives saved forms the new settings once', () => {
  const old = structuredClone(TYPES.filter(t => t.id === 'reversal' || t.id === 'agent_reversal'));
  for (const f of old.flatMap(t => [...t.required, ...t.optional])) {
    if (f.kind === 'txn') delete f.kind;
    if (['ar_txnid', 'ar_amount'].includes(f.id)) delete f.mpesaTxn;
    if (['rev_recipient', 'rev_date_time'].includes(f.id)) { delete f.multiline; delete f.maxLines; }
  }
  expect(upgradeTypes(old, TYPES, 28)).toBe(true);
  expect(old).toEqual(TYPES.filter(t => t.id === 'reversal' || t.id === 'agent_reversal'));
});

describe('Ctrl+Z', () => {
  const setup = () => {
    document.body.innerHTML = '<div><input class="a"><input class="b"><textarea class="other"></textarea></div>';
    const note = attachFieldUndo(document.querySelector('div')!, 'input');
    const [a, b] = [document.querySelector<HTMLInputElement>('.a')!, document.querySelector<HTMLInputElement>('.b')!];
    const type = (box: HTMLInputElement, text: string, inputType = 'insertText') => {
      box.dispatchEvent(new InputEvent('beforeinput', { bubbles: true, cancelable: true, inputType }));
      box.value = text;
      box.dispatchEvent(new InputEvent('input', { bubbles: true, inputType }));
    };
    const press = (box: Element, key: string, more: KeyboardEventInit = {}) =>
      !box.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ctrlKey: true, key, ...more }));
    const put = (box: HTMLInputElement, text: string) => { note(box); box.value = text; note(box); };
    return { a, b, type, press, put };
  };
  it('only ever changes the box it is pressed in, also after text was put in by a button', () => {
    const { a, b, type, press, put } = setup();
    type(a, '07'); type(b, '1');
    put(b, '12345678'); put(b, '87654321');
    const seen = ['z', 'z', 'z', 'z'].map(key => { press(b, key); return b.value; });
    expect([seen, a.value]).toEqual([['12345678', '1', '', ''], '07']);
    press(b, 'y'); press(b, 'Z', { shiftKey: true });
    expect(b.value).toBe('12345678');
  });
  it('takes typing back in one go, and lets the form hear about it', () => {
    const { a, type, press } = setup();
    type(a, '0'); type(a, '07'); type(a, '071');
    const heard: string[] = [];
    a.addEventListener('input', e => heard.push((e as InputEvent).inputType));
    press(a, 'z');
    expect([a.value, heard]).toEqual(['', ['historyUndo']]);
  });
  it('leaves other boxes and keys to the browser', () => {
    const { a, press } = setup();
    expect([press(document.querySelector('.other')!, 'z'), press(a, 'b'), press(a, 'z', { altKey: true })]).toEqual([false, false, false]);
  });
});
