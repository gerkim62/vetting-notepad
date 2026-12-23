import { describe, expect, it } from 'vitest';
import {
  addContact, contactPhone, emptyBook, findCode, findContacts, initials, isCode, mergeBook, otherContacts,
  readBook, removeContact, startDay, topContacts, type ContactBook
} from '../../src/lib/contacts.js';

const make = (...names: string[]): ContactBook => {
  const book = emptyBook();
  names.forEach((n, i) => addContact(book, n, `070000000${i}`));
  return book;
};
const top = (b: ContactBook) => topContacts(b).map(c => c.name);
const use = (b: ContactBook, name: string, times: number) => { b.contacts.find(c => c.name === name)!.uses += times; };

describe('saved contacts', () => {
  it('finds by name or number, ignoring spaces and symbols', () => {
    const b = make('Family Bank', 'I&M Bank', 'Co-op Bank');
    expect(findContacts(b, 'im').map(c => c.name)).toEqual(['I&M Bank']);
    expect(findContacts(b, 'co op').map(c => c.name)).toEqual(['Co-op Bank']);
    expect(findContacts(b, '0700 000 000').map(c => c.name)).toEqual(['Family Bank']);
    expect(findContacts(b, '&')).toEqual([]);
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
    expect(findCode('TLN4AB12CD Confirmed. Ksh500.00 sent to SOME BANK for account 123')).toBe('TLN4AB12CD');
    expect(findCode('Confirmed. Your transaction went through ABCDEFGHIJ')).toBe('');
    expect([isCode('TLN4AB12CD'), isCode('TLN4AB12C'), isCode('4LNTAB12CD')]).toEqual([true, false, false]);
  });

  it('knows a phone number, a short code and a landline', () => {
    expect(['0700 000 001', '+254 700-000-001', '(020) 1234567', '100'].map(contactPhone)).toEqual(['0700000001', '+254700000001', '0201234567', '100']);
    expect(['', 'abc', '12', 'TLN4AB12CD', 'call 0700000001'].map(contactPhone)).toEqual(['', '', '', '', '']);
  });

  it('makes short initials', () => {
    expect(['KPLC', 'Co-op Bank', 'Family', 'I&M Bank', 'NCBA Loop'].map(initials)).toEqual(['KPLC', 'CB', 'FA', 'I&M', 'NCBA']);
  });

  it('ignores broken saved data', () => {
    expect(readBook(null)).toEqual(emptyBook());
    const b = readBook({ contacts: [{ id: 'a', name: 'A', phone: '0700000001', hue: 20, uses: 3 }, { id: 'b', name: '' }, 5], top: ['a', 'a', 'x'], day: 'd' });
    expect(b).toEqual({ contacts: [{ id: 'a', name: 'A', phone: '0700000001', hue: 20, uses: 3 }], top: ['a'], day: 'd' });
  });

  it('adds a backup without replacing a number', () => {
    const b = make('KPLC');
    const other = make('kplc', 'NCBA');
    other.contacts[0]!.phone = '0711111111';
    expect(mergeBook(b, other).map(c => c.phone)).toEqual(['0711111111']);
    expect(b.contacts.map(c => [c.name, c.phone])).toEqual([['KPLC', '0700000000'], ['NCBA', '0700000001']]);
  });
});

it('takes a code without digits when it is typed, pasted alone or confirmed, but not a word in a text', () => {
  expect([isCode('RRRRRRRRRR'), isCode('RRRRRRRRR'), isCode('1RRRRRRRRR')]).toEqual([true, false, false]);
  expect(findCode(' rabcdefghj ')).toBe('RABCDEFGHJ');
  expect(findCode('RABCDEFGHJ Confirmed. Ksh100.00 sent to TEST for account 1')).toBe('RABCDEFGHJ');
  expect(findCode('The registered customer sent RAB1CDEFGH today')).toBe('RAB1CDEFGH');
  expect(findCode('The registered customer called')).toBe('');
});
