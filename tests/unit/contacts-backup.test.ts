import { describe, expect, it } from 'vitest';
import { addContact, emptyBook, mergeBook, readBook, savedBook, type ContactBook } from '../../src/lib/contacts.js';

/**
 * Backup and restore of the contact book.
 * The shape here is the shape the running build writes: one `phone`, no `phones` and no `paybill`.
 * The values are made up. Real backups were used to find the shape, and their contents stay out of the tests.
 */

/** Seven contacts, as a backup of the build before several phones holds them. */
const legacyExport = (): object => ({
  top: ['c1', 'c2', 'c3', 'c4', 'c5'],
  day: '2026-12-28',
  contacts: [
    { id: 'c1', name: 'Maji Safi Water', phone: '0711000111', hue: 150, uses: 9 },
    { id: 'c2', name: 'Zuku', phone: '0722000222', hue: 255, uses: 7 },
    { id: 'c3', name: 'KPLC Prepaid', phone: '0733000333', hue: 20, uses: 5 },
    { id: 'c4', name: 'Shule Bora', phone: '0744000444', hue: 300, uses: 4 },
    { id: 'c5', name: 'Corner Agent', phone: '0755000555', hue: 200, uses: 2 },
    { id: 'c6', name: 'Naivas Supermarket', phone: '0766000666', hue: 340, uses: 1 },
    { id: 'c7', name: 'Umeme Tokens', phone: '0777000777', hue: 275, uses: 0 }
  ]
});
const numbersIn = (book: ContactBook): string[] => book.contacts.flatMap(c => c.phones).sort();
const keysOf = (saved: object): string[] => {
  const contacts: { contacts: object[] } = JSON.parse(JSON.stringify(saved));
  return [...new Set(contacts.contacts.flatMap(c => Object.keys(c)))].sort();
};

describe('a backup written before a contact had several phones', () => {
  it('restores every contact and every number, and loses nothing on the way back out', () => {
    const incoming = readBook(legacyExport());
    expect(incoming.contacts.length).toBe(7);
    expect(incoming.contacts.every(c => c.phones.length === 1)).toBe(true);
    const before = numbersIn(incoming);
    expect(before.length).toBe(7);

    // Restore onto a profile that has no contacts, as the import path does.
    const book = emptyBook();
    expect(mergeBook(book, incoming)).toEqual([]);
    expect(book.contacts.length).toBe(7);

    // Write it back, then read it once more. Nothing may be dropped.
    const again = readBook(JSON.parse(JSON.stringify(savedBook(book))));
    expect(again.contacts.length).toBe(7);
    expect(numbersIn(again)).toEqual(before);
    expect(again.contacts.map(c => c.name)).toEqual(incoming.contacts.map(c => c.name));
  });

  it('keeps the five circles and the day', () => {
    const book = readBook(legacyExport());
    expect(book.top).toEqual(['c1', 'c2', 'c3', 'c4', 'c5']);
    expect(book.day).toBe('2026-12-28');
  });

  it('is written back with both the new field and the old one, so it still opens in 4.3', () => {
    expect(keysOf(savedBook(readBook(legacyExport())))).toEqual(['hue', 'id', 'name', 'paybill', 'phone', 'phones', 'uses']);
  });
});

describe('what savedBook needs from its caller', () => {
  /*
   * savedBook reads `c.phones[0]`, so it only takes a book that readBook made.
   * Both callers do that: panel.ts:2454 saves what load() read, and panel.ts:6487 saves readBook(incoming).
   * This test holds that contract, so that a new caller does not hand it a record straight out of storage.
   */
  it('throws on a record that did not come through readBook', () => {
    const raw = { contacts: [{ id: 'c1', name: 'Maji Safi Water', phone: '0711000111', hue: 150, uses: 9 }], top: [], day: '' };
    expect(() => savedBook(JSON.parse(JSON.stringify(raw)))).toThrow(TypeError);
    expect(() => savedBook(readBook(raw))).not.toThrow();
  });

  it('takes a book that was only made in memory', () => {
    const book = emptyBook();
    addContact(book, 'Zuku', ['0711000111']);
    expect(() => savedBook(book)).not.toThrow();
  });
});

describe('what a restore leaves behind', () => {
  it('drops a contact whose only number cannot be read', () => {
    const book = readBook({ contacts: [{ id: 'c1', name: 'No Number', phone: 'ask the agent', hue: 0, uses: 0 }], top: ['c1'], day: '' });
    expect(book.contacts).toEqual([]);
  });

  it('keeps the numbers that are already here when a name comes back a second time', () => {
    const mine = emptyBook();
    addContact(mine, 'Zuku', ['0711000111', '0722000222']);
    const different = mergeBook(mine, readBook({ contacts: [{ id: 'x', name: 'Zuku', phone: '0733000333', hue: 0, uses: 0 }], top: [], day: '' }));
    expect(mine.contacts[0]?.phones).toEqual(['0711000111', '0722000222']);
    expect(different.map(c => c.name)).toEqual(['Zuku']);
  });
});
