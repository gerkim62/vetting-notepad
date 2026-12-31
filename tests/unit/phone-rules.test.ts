import { describe, expect, it } from 'vitest';
import { callerNumber } from '../../src/lib/caller.js';
import { contactPhone } from '../../src/lib/contacts.js';
import { phoneLength } from '../../src/lib/field-length.js';
import { pasteProblem } from '../../src/lib/paste-check.js';
import { phonesIn } from '../../src/lib/pick.js';

/**
 * VetPad has more than one rule for what a number is, and they do not agree.
 * These tests hold the disagreements as they are now, so that a change to any one rule
 * shows which of the others it moves. They are a record, not an opinion: see the study in
 * the notes for which rule each caller should use.
 *
 * The shapes come from ten recordings of the real View 360 pages. The digits are made up.
 */

/** Accepts a whole value. True when the rule says "this is a phone number". */
const RULES: Record<string, (text: string) => boolean> = {
  // pick.ts:25-26. The only rule that asks for 254 or 0 in front. Lets a landline through.
  phonesIn: t => phonesIn(t).length > 0,
  // contacts.ts:34-38. Any number a customer can be told to call: 3 to 10 digits, short codes and landlines.
  contactPhone: t => contactPhone(t) !== '',
  // caller.ts:23-26. The number of the line that is calling.
  callerNumber: t => callerNumber(t) !== '',
  // paste-check.ts:11-15. Whether a paste may go in a box marked `phone`.
  isPhone: t => pasteProblem({ phone: true }, t) === ''
};

/**
 * Every row is a shape seen in rendered View 360 text, and what each rule answers for it.
 * `true` means the rule says "this is a phone number". The four columns are, in order:
 * phonesIn, contactPhone, callerNumber, isPhone.
 */
const TABLE: [what: string, value: string, answers: [boolean, boolean, boolean, boolean]][] = [
  ['bare national, 9 digits',           '711087000',            [false, true, true, true]],
  ['with 254',                          '254711087000',         [true, true, true, true]],
  ['with +254',                         '+254711087000',        [true, true, true, true]],
  ['with the first 0',                  '0711087000',           [true, true, true, true]],
  ['landline',                          '0202222222',           [true, true, false, false]],
  ['short code',                        '100',                  [false, true, false, false]],
  ['till or paybill number',            '505044',               [false, true, false, false]],
  ['ID number, 8 digits',               '12345678',             [false, true, false, false]],
  ['ID number, 9 digits starting 7',    '712345678',            [false, true, true, true]],
  ['SIM serial, 20 digits',             '89254021000000001234', [false, false, false, false]],
  ['an amount',                         '1,250.00',             [false, false, false, false]]
];

describe('the rules for a phone number do not agree', () => {
  it.each(TABLE)('%s', (_what, value, answers) => {
    expect([RULES.phonesIn!(value), RULES.contactPhone!(value), RULES.callerNumber!(value), RULES.isPhone!(value)]).toEqual(answers);
  });

  it('has no row on which all four agree that a value is a phone, unless it carries 254 or a 0', () => {
    const agree = TABLE.filter(([, , a]) => a.every(Boolean)).map(([what]) => what);
    expect(agree).toEqual(['with 254', 'with +254', 'with the first 0']);
  });

  it('refuses the form that View 360 shows most, and only in one rule', () => {
    // 4854 of 5084 phone numbers in rendered View 360 text have no first 0: 95.5%.
    const bare = '711087000';
    expect(phonesIn(bare)).toEqual([]);
    expect([contactPhone(bare), callerNumber(bare), pasteProblem({ phone: true }, bare), phoneLength(bare)])
      .toEqual(['0711087000', '711087000', '', 9]);
  });

  it('gives three different answers for the same number', () => {
    // One value, three canonical forms: with the 0, without it, and as digits for the counter.
    expect(contactPhone('0711087000')).toBe('0711087000');
    expect(callerNumber('0711087000')).toBe('711087000');
    expect(phoneLength('0711087000')).toBe(10);
  });

  it('disagrees about a landline', () => {
    const landline = '0202222222';
    expect([phonesIn(landline).length > 0, contactPhone(landline) !== '']).toEqual([true, true]);
    expect([callerNumber(landline) !== '', pasteProblem({ phone: true }, landline) === '']).toEqual([false, false]);
  });

  it('cannot tell a nine digit ID number from a phone, in every rule but one', () => {
    // 109 of 429 ID numbers on the real pages have 9 digits; 20 of those start with 1 or 7.
    const id = '712345678';
    expect(phonesIn(id)).toEqual([]);
    expect([contactPhone(id), callerNumber(id)]).toEqual(['0712345678', '712345678']);
  });
});

describe('the rules for the other numbers refuse real values', () => {
  it('refuses a nine digit ID number', () => {
    // 109 of 429 ID numbers in the recordings are 9 digits: 25.4% of them.
    expect(pasteProblem({ kind: 'id' }, '123456789')).toBe('Not an ID number');
    expect(pasteProblem({ kind: 'id' }, '12345678')).toBe('');
    expect(pasteProblem({ kind: 'id' }, '1234567')).toBe('');
  });

  it('refuses a twenty one digit SIM serial', () => {
    // 130 of 553 serials in the recordings are 21 digits: 23.5% of them.
    expect(pasteProblem({ kind: 'serial' }, '892540210000000012345')).toBe('Not a SIM serial');
    expect(pasteProblem({ kind: 'serial' }, '89254021000000001234')).toBe('');
    expect(pasteProblem({ kind: 'serial' }, '8925 4021 0000 0000 1234')).toBe('');
  });
});
