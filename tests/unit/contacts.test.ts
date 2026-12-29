import { describe, expect, it } from 'vitest';
import {
  addContact, contactPhone, emptyBook, initials, mergeBook, otherContacts,
  readBook, removeContact, savedBook, startDay, topContacts, type ContactBook
} from '../../src/lib/contacts.js';
import {
  addParts, choices, emptyDraft, findParts, finishCodes, finishPhones, listed, pickContact, saveState, typeOrg, type Draft
} from '../../src/lib/contact-draft.js';
import { codesIn, isCode } from '../../src/lib/pick.js';

const make = (...names: string[]): ContactBook => {
  const book = emptyBook();
  names.forEach((n, i) => addContact(book, n, [`070000000${i}`]));
  return book;
};
const top = (b: ContactBook) => topContacts(b).map(c => c.name);
const use = (b: ContactBook, name: string, times: number) => { b.contacts.find(c => c.name === name)!.uses += times; };

describe('saved contacts', () => {
  it('finds by name, phone or paybill, ignoring spaces and symbols', () => {
    const b = make('Family Bank', 'I&M Bank', 'Co-op Bank');
    b.contacts[2]!.paybill = '400200';
    const find = (org: string, more: Partial<Draft> = {}) => {
      const { list, isGuess } = choices({ ...emptyDraft(), org, ...more }, b, b.contacts);
      return [isGuess, ...list.map(c => c.name)];
    };
    expect(find('im')).toEqual([true, 'I&M Bank']);
    expect(find('co op')).toEqual([true, 'Co-op Bank']);
    expect(find('0700 000 000')).toEqual([true, 'Family Bank']);
    expect(find('4002')).toEqual([true, 'Co-op Bank']);
    expect(find('FAMILY BANK PESA PAP')).toEqual([true, 'Family Bank']);
    expect(find('', { paybill: '400200' })).toEqual([true, 'Co-op Bank']);
    expect(find('', { phones: ['0700000001'] })).toEqual([true, 'I&M Bank']);
    expect(find('Zuku')).toEqual([true]);
    expect(find('')).toEqual([false, 'Family Bank', 'I&M Bank', 'Co-op Bank']);
  });

  it('fills free circles, then puts the rest in rows by name', () => {
    const b = make('E', 'D', 'C', 'B', 'A', 'Z', 'Y');
    expect(top(b)).toEqual(['E', 'D', 'C', 'B', 'A']);
    expect(otherContacts(b).map(c => c.name)).toEqual(['Y', 'Z']);
  });

  it('changes the circles only on a new day, and only the one that lost its place', () => {
    const b = make('A', 'B', 'C', 'D', 'E', 'F');
    startDay(b, 'mon');
    ['A', 'B', 'D', 'E'].forEach(n => use(b, n, 2));
    use(b, 'F', 9);
    expect(startDay(b, 'mon')).toBe(false);
    expect(top(b)).toEqual(['A', 'B', 'C', 'D', 'E']);
    expect(startDay(b, 'tue')).toBe(true);
    expect(top(b)).toEqual(['A', 'B', 'F', 'D', 'E']);
  });

  it('keeps the others and all colours in place after a removal', () => {
    const b = make('A', 'B', 'C', 'D', 'E', 'F', 'G');
    use(b, 'G', 1);
    const hues = Object.fromEntries(b.contacts.map(c => [c.name, c.hue]));
    removeContact(b, b.contacts[1]!.id);
    expect(top(b)).toEqual(['A', 'G', 'C', 'D', 'E']);
    expect(b.contacts.every(c => c.hue === hues[c.name])).toBe(true);
    const few = make('A', 'B', 'C');
    removeContact(few, few.contacts[0]!.id);
    expect(top(few)).toEqual(['B', 'C']);
  });

  it('gives neighbours different colours', () => {
    expect(new Set(make('A', 'B', 'C', 'D', 'E', 'F').contacts.map(c => c.hue)).size).toBe(6);
  });

  it('takes only the code out of an M-PESA message', () => {
    expect(codesIn('TLN4AB12CD Confirmed. Ksh500.00 sent to SOME BANK for account 123')).toEqual(['TLN4AB12CD']);
    expect(codesIn('Confirmed. Your transaction went through ABCDEFGHIJ')).toEqual([]);
    expect([isCode('TLN4AB12CD'), isCode('TLN4AB12C'), isCode('4LNTAB12CD')]).toEqual([true, false, false]);
  });

  it('knows a phone number, a short code and a landline, and gives a missing first 0 back', () => {
    expect(['0700 000 001', '+254 700-000-001', '(020) 1234567', '100'].map(contactPhone)).toEqual(['0700000001', '0700000001', '0201234567', '100']);
    expect(['711000001', '254711000001', '202000001', '020222186'].map(contactPhone)).toEqual(['0711000001', '0711000001', '0202000001', '020222186']);
    expect(['', 'abc', '12', 'TLN4AB12CD', 'call 0700000001'].map(contactPhone)).toEqual(['', '', '', '', '']);
  });

  it('makes short initials', () => {
    expect(['KPLC', 'Co-op Bank', 'Family', 'I&M Bank', 'NCBA Loop'].map(initials)).toEqual(['KPLC', 'CB', 'FA', 'I&M', 'NCBA']);
  });

  it('ignores broken saved data', () => {
    expect(readBook(null)).toEqual(emptyBook());
    const b = readBook({ contacts: [{ id: 'a', name: 'A', phone: '0700000001', hue: 20, uses: 3 }, { id: 'b', name: '' }, 5], top: ['a', 'a', 'x'], day: 'd' });
    expect(b).toEqual({ contacts: [{ id: 'a', name: 'A', phones: ['0700000001'], paybill: '', hue: 20, uses: 3 }], top: ['a'], day: 'd' });
  });

  it('keeps contacts of 4.3, and saves them so that 4.3 can read them too', () => {
    const b = readBook({ contacts: [{ id: 'a', name: 'A', phone: '711000001', hue: 20, uses: 3 }], top: ['a'], day: 'd' });
    expect(b.contacts[0]!.phones).toEqual(['0711000001']);
    Object.assign(b.contacts[0]!, { phones: ['0711000001', '0732000001'], paybill: '400200' });
    const saved = JSON.parse(JSON.stringify(savedBook(b)));
    expect(saved.contacts[0].phone).toBe('0711000001');
    expect(readBook(saved)).toEqual(b);
  });

  it('adds a backup without replacing a number', () => {
    const b = make('KPLC');
    const other = make('kplc', 'NCBA');
    Object.assign(other.contacts[0]!, { phones: ['0711111111'], paybill: '888880' });
    expect(mergeBook(b, other).map(c => c.phones)).toEqual([['0711111111']]);
    expect(b.contacts.map(c => [c.name, c.phones, c.paybill])).toEqual([['KPLC', ['0700000000'], '888880'], ['NCBA', ['0700000001'], '']]);
  });
});

it('takes a code without digits when it is typed, pasted alone or confirmed, but not a word in a text', () => {
  expect([isCode('RRRRRRRRRR'), isCode('RRRRRRRRR'), isCode('1RRRRRRRRR')]).toEqual([true, false, false]);
  expect(codesIn(' rabcdefghj ')).toEqual(['RABCDEFGHJ']);
  expect(codesIn('RABCDEFGHJ Confirmed. Ksh100.00 sent to TEST for account 1')).toEqual(['RABCDEFGHJ']);
  expect(codesIn('The registered customer sent RAB1CDEFGH today')).toEqual(['RAB1CDEFGH']);
  expect(codesIn('The registered customer called')).toEqual([]);
});

describe('the boxes of a Paybill SMS', () => {
  const A = 'TLS1AB2CD3', B = 'TLS4EF5GH6';
  const book = (): ContactBook => {
    const b = emptyBook();
    addContact(b, 'Umeme Tokens', ['0711000222', '0732000222'], '888111');
    addContact(b, 'Shule Bora', ['0722000333']);
    return b;
  };
  const draft = (more: Partial<Draft>): Draft => ({ ...emptyDraft(), ...more });
  const sms = (code: string, org: string) => `${code} Confirmed. Ksh500.00 sent to ${org} for account 0712345678 on 28/12/26 at 9:10 AM New M-PESA balance is Ksh1,540.00.`;

  it('sorts whatever was copied', () => {
    expect(findParts(`${sms(A, 'UMEME TOKENS')}\n${sms(B, 'UMEME TOKENS')}`)).toEqual({ codes: [A, B], phones: [], paybill: '', org: 'UMEME TOKENS' });
    expect(findParts('Tel: 0711 000 555 / +254 732 000 555')).toEqual({ codes: [], phones: ['0711000555', '0732000555'], paybill: '', org: '' });
    expect(findParts('505044')).toMatchObject({ paybill: '505044', phones: [], org: '' });
    expect(findParts('Paybill No: 505044, call 020 2720231')).toMatchObject({ paybill: '505044', phones: ['0202720231'] });
    expect(findParts('400200 - Co-operative Bank')).toMatchObject({ paybill: '400200', org: 'Co-operative Bank' });
    expect(findParts('NGUSERO LOGISTICS')).toEqual({ codes: [], phones: [], paybill: '', org: 'NGUSERO LOGISTICS' });
    expect(findParts(`${A} 06/10/2026 07:30:00 Pay Bill 400200 - Co-operative Bank Money Transfer Completed KES -3,000.00`)).toMatchObject({ codes: [A], paybill: '400200' });
  });

  it('never takes the customer’s own number for the organization’s', () => {
    expect(findParts(`Calling Number: 0712345678\nTransaction ID: ${A}`)).toMatchObject({ codes: [A], phones: [] });
    expect(findParts('Affected M-PESA Line: 0712345678').phones).toEqual([]);
  });

  it('adds to what is there, and knows a saved organization by its name or paybill', () => {
    const one = addParts(emptyDraft(), book(), findParts(sms(A, 'UMEME TOKENS')), false);
    expect(one).toMatchObject({ codes: [A], org: 'Umeme Tokens', phones: ['0711000222', '0732000222'], paybill: '888111' });
    expect(addParts(one, book(), findParts(sms(B, 'SOMEONE ELSE')), false)).toMatchObject({ codes: [A, B], org: 'Umeme Tokens' });
    expect(addParts(emptyDraft(), book(), findParts('888111'), false)).toMatchObject({ org: 'Umeme Tokens', phones: ['0711000222', '0732000222'] });
    expect(addParts(draft({ phones: ['0700000009'] }), book(), findParts('0711 000 555'), false).phones).toEqual(['0700000009', '0711000555']);
  });

  it('never keeps the phones of the last organization for another one', () => {
    const b = book(), picked = pickContact(draft({ codes: [A] }), b, b.contacts[0]!);
    expect(typeOrg(picked, b, 'Umeme Tokens Ltd')).toMatchObject({ phones: ['0711000222', '0732000222'], from: b.contacts[0]!.id });
    expect(typeOrg(picked, b, 'Z')).toMatchObject({ codes: [A], phones: [], paybill: '', from: '' });
    expect(typeOrg({ ...picked, phones: [...picked.phones, '0700000009'] }, b, '').phones).toEqual(['0700000009']);
    expect(pickContact(picked, b, b.contacts[1]!)).toMatchObject({ org: 'Shule Bora', phones: ['0722000333'], paybill: '' });
    expect(addParts(picked, b, findParts('Maji Safi'), true)).toMatchObject({ org: 'Maji Safi', phones: [] });
  });

  it('turns a typed code or phone into a value when it is whole, and keeps the rest', () => {
    expect(finishCodes(draft({ codeText: 'tls1ab2cd3' }))).toMatchObject({ codes: [A], codeText: '' });
    expect(finishCodes(draft({ codes: [A], codeText: `${A}, ${B} tls4` }))).toMatchObject({ codes: [A, B], codeText: 'tls4' });
    expect(finishCodes(draft({ codeText: 'tls4' }))).toMatchObject({ codes: [], codeText: 'tls4' });
    const typing = (phoneText: string) => finishPhones(draft({ phoneText }), true);
    expect(typing('0711 000 22').phones).toEqual([]);
    expect(typing('0711 000 222').phones).toEqual(['0711000222']);
    expect(typing('+254711000222').phones).toEqual(['0711000222']);
    expect(typing('100').phones).toEqual([]);
    const done = (phoneText: string) => { const d = finishPhones(draft({ phoneText }), false); return [d.phones, d.phoneText]; };
    expect(done('100')).toEqual([['100'], '']);
    expect(done('020222186')).toEqual([['020222186'], '']);
    expect(done('0711000222 / 0732000222')).toEqual([['0711000222', '0732000222'], '']);
    expect(done('888880')).toEqual([[], '888880']);
    expect(done('0711000222, 07')).toEqual([['0711000222'], '07']);
  });

  it('says what can be saved', () => {
    const b = book(), picked = pickContact(emptyDraft(), b, b.contacts[0]!);
    expect(saveState(picked, b)).toBe('saved');
    expect(saveState({ ...picked, phones: ['0711000222'] }, b)).toBe('update');
    expect(saveState({ ...picked, org: 'UMEME TOKENS' }, b)).toBe('update');
    expect(saveState(typeOrg(picked, b, 'Umeme Token'), b)).toBe('rename');
    expect(saveState(draft({ org: 'New', phones: ['100'] }), b)).toBe('save');
    expect(saveState(draft({ org: 'New' }), b)).toBe('none');
  });

  it('lists values as words', () => {
    expect([[], ['A'], ['A', 'B'], ['A', 'B', 'C']].map(x => listed(x, 'and'))).toEqual(['', 'A', 'A and B', 'A, B and C']);
  });
});
