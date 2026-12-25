import { describe, it, expect } from 'vitest';
import { isV360Message, isView360Url, readView360, resolveRef, verdict, hintText } from '../../src/lib/view360.js';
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

  it('applies the M-PESA balance margins', () => {
    expect(check('mpesaBalance', '1450')).toBe('passed');
    expect(check('mpesaBalance', '1,640')).toBe('passed');
    expect(check('mpesaBalance', '1400')).toBe('failed');
    const at = (actual: string, typed: string) => verdict('mpesaBalance', typed, { values: [actual], complete: true, available: true }, true);
    expect([at('80', '90'), at('80', '91'), at('500', '550'), at('500', '551')]).toEqual(['passed', 'failed', 'passed', 'failed']);
    expect([at('20000', '22000'), at('20000', '22100'), at('0', '5')]).toEqual(['passed', 'failed', 'failed']);
  });

  it('reads airtime from its own card, and never fails an answer to it', () => {
    expect(read().refs.airtimeBalance).toEqual({ values: ['60.40 KES'], complete: true, available: true });
    expect(read({ loading: true }).refs.airtimeBalance).toBeUndefined();
    expect(read({ airtime: '0.00' }).refs.airtimeBalance!.values).toEqual(['0.00 KES']);
    expect([check('airtimeBalance', '60'), check('airtimeBalance', '75')]).toEqual(['passed', null]);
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
