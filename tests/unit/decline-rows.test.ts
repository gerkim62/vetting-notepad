import { expect, it } from 'vitest';
import { reasonApplies, tileSpans } from '../../src/lib/decline-rows.js';
import { sameNumber } from '../../src/lib/view360.js';

it('leaves no row half empty', () => {
  expect([1, 2, 3, 4, 5].map(tileSpans)).toEqual([[6], [3, 3], [2, 2, 2], [3, 3, 3, 3], [2, 2, 2, 3, 3]]);
  for (let n = 1; n < 30; n++) {
    const spans = tileSpans(n);
    expect(spans).toHaveLength(n);
    let row = 0;
    for (const s of spans) { row += s; expect(row).toBeLessThanOrEqual(6); if (row === 6) row = 0; }
    expect(row).toBe(0);
  }
});

/** The one in the config: "Not Active // IN-Data", hung on the calling number, about the M-PESA line. */
const notActive = { attachTo: 'callno', onlyWhenDifferent: 'msisdn' };
const form = (callno: string, msisdn: string) => (id: string) => ({ callno, msisdn })[id] ?? '';
const applies = (callno: string, msisdn: string) => reasonApplies(notActive, form(callno, msisdn), sameNumber);

it('keeps a reason that names no other field', () => {
  expect(reasonApplies({ attachTo: 'callno' }, form('0722000111', '0722000111'), sameNumber)).toBe(true);
  expect(reasonApplies({}, form('0722000111', '0722000111'), sameNumber)).toBe(true);
  // Nothing to compare it with, so the reason stands.
  expect(reasonApplies({ onlyWhenDifferent: 'msisdn' }, form('0722000111', '0733555777'), sameNumber)).toBe(true);
});

it('drops the reason while the two numbers are one line', () => {
  expect(applies('0722000111', '0722000111')).toBe(false);
  // The agent may have typed one of them in international form.
  expect(applies('254722000111', '0722000111')).toBe(false);
  expect(applies('0722000111', ' 254722000111 ')).toBe(false);
});

it('keeps the reason when the customer is calling about another line', () => {
  expect(applies('0733555777', '0722000111')).toBe(true);
});

it('keeps the reason until both numbers are in', () => {
  expect(applies('', '')).toBe(true);
  expect(applies('0722000111', '')).toBe(true);
  expect(applies('', '0722000111')).toBe(true);
  expect(applies('   ', '0722000111')).toBe(true);
  // Half a number is not yet the same number, and must not take the reason away early.
  expect(applies('0722', '0722000111')).toBe(true);
});
