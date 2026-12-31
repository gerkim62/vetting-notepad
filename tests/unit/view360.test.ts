import { describe, it, expect } from 'vitest';
import { isV360Message, isView360Url, mergeRefs, readView360, unsureText, resolveRef, verdict, hintText } from '../../src/lib/view360.js';
import { view360Page, type PageOptions } from './view360-page.js';

const read = (o?: PageOptions) => {
  const doc = document.implementation.createHTMLDocument();
  doc.body.innerHTML = view360Page(o);
  const snap = readView360(doc);
  if (!snap) throw new Error('nothing read');
  return snap;
};
const check = (key: string, typed: string, final = true, o?: PageOptions) => verdict(key, typed, resolveRef(read(o).refs, key), final);

describe('reading View 360', () => {
  it('reads primary details from the Bio Card, not the M-PESA card', () => {
    const { msisdn, refs } = read();
    expect(msisdn).toBe('711111111');
    expect(refs.fullName?.values).toEqual(["JANE O'DOE"]);
    expect(refs.idNumber?.values).toEqual(['01234567']);
    expect(refs.yob?.values).toEqual(['1990']);
  });

  it('includes a middle name when there is one', () => {
    expect(read({ middle: 'ANN' }).refs.fullName?.values).toEqual(["JANE ANN O'DOE"]);
  });

  it('never picks up transactions', () => {
    expect(JSON.stringify(read())).not.toMatch(/SECRETTXN|777/);
  });

  it('treats a card that is still loading as unknown', () => {
    expect(read({ loading: true }).refs.mpesaBalance).toBeUndefined();
  });

  it('knows which limits can be asked', () => {
    expect(read().refs.fulizaLimit?.available).toBe(true);
    expect(read({ fulizaOptIn: 'N/A' }).refs.fulizaLimit?.available).toBe(false);
    expect(read().refs.kcbLimit?.available).toBe(true);
  });

  it('does not take a limit of 0 as "not opted in"', () => {
    const fuliza = read({ fuliza: '0 KES' }).refs.fulizaLimit!;
    expect([fuliza.available, hintText('fulizaLimit', fuliza)]).toEqual([true, '0']);
    const unsure = read().refs.mshwariLimit!;
    expect(unsure.available).toBeNull();
    const fees = read({ mshwariFee: '9 KES' }).refs.mshwariLimit!;
    expect([fees.available, hintText('mshwariLimit', fees)]).toEqual([true, '0']);
    const saver = read({ mshwariSavings: '25.00 KES' }).refs.mshwariLimit!;
    expect([saver.available, verdict('mshwariLimit', '0', saver, true)]).toEqual([true, 'passed']);
  });

  it('returns nothing when no customer is open', () => {
    const doc = document.implementation.createHTMLDocument();
    doc.body.innerHTML = '<p>Home</p>';
    expect(readView360(doc)).toBeNull();
  });
});

describe('automatic pass and fail', () => {
  it('matches names in any order and case, but needs all of them', () => {
    expect(check('fullName', "o'doe jane")).toBe('passed');
    expect(check('fullName', 'Jane')).toBe('failed');
    expect(check('fullName', 'Jane', false)).toBeNull();
  });

  it('ignores leading zeros in ID numbers', () => {
    expect(check('idNumber', '1234567')).toBe('passed');
    expect(check('idNumber', '1234568')).toBe('failed');
  });

  it('checks the year of birth', () => {
    expect(check('yob', '1990')).toBe('passed');
    expect(check('yob', '1991')).toBe('failed');
    expect(check('yob', '19')).toBeNull();
  });

  it('accepts numbers dialled at least twice, with or without the leading 0', () => {
    expect(check('fdns', '0700000001')).toBe('passed');
    expect(check('fdns', '700000002')).toBe('passed');
    expect(check('fdns', '0700000003')).toBe('failed');
  });

  it('does not fail a number that may be on another page or hidden by a search', () => {
    expect(check('fdns', '0799999999', true, { fdnPage: '1–3 of 24' })).toBeNull();
    expect(check('fdns', '0799999999', true, { fdnSearch: '700' })).toBeNull();
  });

  it('remembers the pages of dialled numbers already opened, and fails only once every row was seen', () => {
    const first = read({ fdnPage: '1–3 of 5' }).refs;
    const second = read({ fdnPage: '4–5 of 5', fdn: [['(+700) 000-004', '2'], ['(+700) 000-005', '1']] }).refs;
    const typed = (number: string, refs: typeof first) => verdict('fdns', number, refs.fdns!, true);
    expect([typed('0700000001', second), typed('0799999999', first)]).toEqual([null, null]);
    const both = mergeRefs(first, second);
    expect([typed('0700000001', both), typed('0700000004', both), typed('0799999999', both)]).toEqual(['passed', 'passed', 'failed']);
    // A search shows a few rows only, and takes nothing away.
    const searched = read({ fdnSearch: '700', fdnPage: '1–1 of 1', fdn: [['(+700) 000-004', '2']] }).refs;
    expect([typed('0700000001', mergeRefs(first, searched)), typed('0700000004', mergeRefs(first, searched)), typed('0799999999', mergeRefs(first, searched))]).toEqual(['passed', 'passed', null]);
    // Another length is another list.
    expect(mergeRefs(first, read({ fdnPage: '4–5 of 9' }).refs).fdns!.rows).toEqual([4, 5, 6]);
  });

  it('knows the whole list although the last count runs into the page numbers', () => {
    const { fdns } = read({ fdn: [['(+700) 000-001', '3'], ['(+700) 000-002', '3']], fdnPage: '1–2 of 2' }).refs;
    expect(fdns).toMatchObject({ complete: true, rows: [1, 2], total: 2 });
  });

  it('keeps an answer when the search in View 360 finds nothing', () => {
    const list = read().refs;
    const none = mergeRefs(mergeRefs(list, read({ fdnSearch: '7', fdnPage: '1–1 of 1', fdn: [['(+700) 000-002', '3']] }).refs), read({ fdnSearch: '071', fdnPage: '', fdn: [] }).refs);
    expect(verdict('fdns', '0700000001', none.fdns!, true)).toBe('passed');
  });

  it('says what to do about a dialled number it did not find', () => {
    const ref = read({ fdnPage: '1–3 of 24' }).refs.fdns!;
    expect([unsureText('fdns', '0799999999', ref), unsureText('fdns', '0700000003', ref), unsureText('mpesaBalance', '5', ref)]).toEqual(['Search 360', 'Called once', '360 ?']);
  });

  it('applies the M-PESA balance margins', () => {
    expect(check('mpesaBalance', '1450')).toBe('passed');
    expect(check('mpesaBalance', '1,640')).toBe('passed');
    expect(check('mpesaBalance', '1400')).toBe('failed');
    const at = (actual: string, typed: string) => verdict('mpesaBalance', typed, { values: [actual], complete: true, available: true }, true);
    expect([at('80', '90'), at('80', '91'), at('500', '550'), at('500', '551')]).toEqual(['passed', 'failed', 'passed', 'failed']);
    expect([at('20000', '22000'), at('20000', '22100'), at('0', '5')]).toEqual(['passed', 'failed', 'failed']);
  });

  const against = (key: string, actual: string, ...typed: string[]) => typed.map(t => verdict(key, t, { values: [actual], complete: true, available: true }, true));
  it.each(['airtimeBalance', 'mpesaBalance'])('fails 1 or 5 when the balance is 0: %s', key => {
    expect(against(key, '0.00', '0', '1', '5')).toEqual(['passed', 'failed', 'failed']);
    expect(against(key, '0.40', '0', '0.40', '1', '5')).toEqual(['passed', 'passed', 'failed', 'failed']);
  });
  it('gives airtime the same margins as the M-PESA balance', () => {
    expect(against('airtimeBalance', '60.40', '60', '70', '71', '50', '51')).toEqual(['passed', 'passed', 'failed', 'failed', 'passed']);
    expect(against('airtimeBalance', '500', '550', '551')).toEqual(['passed', 'failed']);
    expect(against('airtimeBalance', '5000', '5100', '5101')).toEqual(['passed', 'failed']);
    expect(against('airtimeBalance', '20000', '22000', '22001')).toEqual(['passed', 'failed']);
  });
  it.each(['fulizaLimit', 'mshwariLimit', 'kcbLimit'])('wants the exact figure for %s', key => {
    expect(against(key, '1500', '1500', '1,500', '1.5k', '1499', '1501', '1500.5')).toEqual(['passed', 'passed', 'passed', 'failed', 'failed', 'failed']);
    expect(against(key, '1500.75', '1500', '1500.75', '1501')).toEqual(['passed', 'passed', 'failed']);
    expect(against(key, '0', '0', '1')).toEqual(['passed', 'failed']);
  });
  it('leaves an answer without one clear amount to the agent', () => {
    expect(against('airtimeBalance', '60', 'none', '50 or 60', '50-60')).toEqual([null, null, null]);
    expect(against('mpesaBalance', '5000', '5k', '5 k', '2k')).toEqual(['passed', 'passed', 'failed']);
  });

  it('reads airtime from the balances', () => {
    expect(read().refs.airtimeBalance).toEqual({ values: ['60.40'], complete: true, available: true });
    expect(read({ loading: true }).refs.airtimeBalance).toBeUndefined();
    expect(read({ airtime: '0.00' }).refs.airtimeBalance!.values).toEqual(['0.00']);
    expect([check('airtimeBalance', '60'), check('airtimeBalance', '75')]).toEqual(['passed', 'failed']);
  });

  it.each([
    ['right after its label', '<section><p>Balances</p><p>Airtime</p><p>1,060.40 <span>KES</span></p><p>Bonga Points</p><p>777</p></section>'],
    ['with the currency first', '<section><p>Balances</p><p>Airtime</p><p><span>KES</span> 1,060.40</p><p>Bonga Points</p><p>777</p></section>'],
  ])('reads airtime %s', (_, balances) => {
    expect(read({ balances }).refs.airtimeBalance?.values).toEqual(['1,060.40']);
  });

  it('never takes the points for airtime', () => {
    expect(read({ balances: '<section><p>Balances</p><p>Airtime</p><p>N/A</p><p>Bonga Points</p><p>777</p></section>' }).refs.airtimeBalance).toBeUndefined();
    expect(read({ balances: '<section><p>Balances</p><p>Bonga Points</p><p>777</p></section>' }).refs.airtimeBalance).toBeUndefined();
  });

  it('needs exact limits but lets the customer leave out cents', () => {
    expect(check('fulizaLimit', '1500')).toBe('passed');
    expect(check('fulizaLimit', '1510')).toBe('failed');
  });

  it('accepts line or M-PESA registration, by month and year', () => {
    const key = 'lineRegDate|mpesaRegDate';
    expect(check(key, 'March 2019')).toBe('passed');
    expect(check(key, '06/2020')).toBe('passed');
    expect(check(key, '2019-03-05')).toBe('passed');
    expect(check(key, 'April 2019')).toBe('failed');
    expect(check(key, '2019')).toBeNull();
    expect(check(key, 'April 2019', true, { loading: true })).toBe('failed');
    expect(check(key, 'March 2019', true, { loading: true })).toBe('passed');
  });

  it('decides nothing without a View 360 value', () => {
    expect(verdict('idNumber', '1', null, true)).toBeNull();
    expect(verdict('gender', 'F', { values: ['M'], complete: true, available: true }, true)).toBeNull();
  });
});

describe('message checks', () => {
  it('only trusts the View 360 site', () => {
    expect(isView360Url('https://www.view360.safaricom.co.ke/home')).toBe(true);
    expect(isView360Url('http://www.view360.safaricom.co.ke/home')).toBe(false);
    expect(isView360Url('https://view360.safaricom.co.ke.evil.test/')).toBe(false);
    expect(isView360Url(undefined)).toBe(false);
  });
  it('rejects malformed messages', () => {
    expect(isV360Message({ type: 'VPAD_V360_LINK' })).toBe(false);
    expect(isV360Message({ type: 'OTHER', snapshot: { msisdn: '1', refs: {} } })).toBe(false);
  });
});
