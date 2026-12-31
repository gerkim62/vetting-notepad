import { describe, expect, it } from 'vitest';
import { CALL_ATTR, CallTracker, V360_CALLER, V360_SHOWN, callHash, callerNumber, readCaller, isPageReport, sameIdNumber } from '../../src/lib/caller.js';

describe('caller number', () => {
  it('accepts only a mobile number', () => {
    expect(['711111111', '0711 111 111', '+254711111111', '254111111111'].map(callerNumber))
      .toEqual(['711111111', '711111111', '711111111', '111111111']);
    expect(['', 'no call', '12345678', '0711111111x', '<b>711111111</b>', '811111111', null].map(callerNumber)).toEqual(Array(7).fill(''));
  });
  it('checks the shape of reports', () => {
    expect([{ type: V360_CALLER, number: '', call: '' }, { type: V360_SHOWN, idNumber: '1' }].every(isPageReport)).toBe(true);
    expect([null, {}, { type: V360_CALLER }, { type: V360_CALLER, number: '711111111' }, { type: V360_CALLER, number: '', call: 5 }, { type: V360_SHOWN, idNumber: 5 }].some(isPageReport)).toBe(false);
  });
  it('accepts only a short plain hash', () => {
    expect(['a1B2', 'f'.repeat(64)].map(callHash)).toEqual(['a1B2', 'f'.repeat(64)]);
    expect(['', 'f'.repeat(65), 'a b', 'a-b', '<b>', 'a\n', null, 5].map(callHash)).toEqual(Array(8).fill(''));
  });
  it('reads number and call together, or not at all', () => {
    const read = (value: string, call?: string) => {
      const box = document.createElement('input');
      box.setAttribute('value', value);
      if (call !== undefined) box.setAttribute(CALL_ATTR, call);
      return readCaller(box);
    };
    const none = { number: '', call: '' };
    expect([read('711111111', 'a1'), read('', ''), read('', 'a1'), read('hello', 'a1')])
      .toEqual([{ number: '711111111', call: 'a1' }, none, none, none]);
    expect([read('711111111'), read('711111111', ''), read('711111111', 'a 1'), readCaller(null)]).toEqual([null, null, null, null]);
  });
  it('compares ID numbers without leading zeros', () => {
    expect([sameIdNumber('01234567', '1234567'), sameIdNumber('1234567', '1234568')]).toEqual([true, false]);
  });
});

describe('call tracker', () => {
  const A = '711111111', B = '722222222';
  it('knows a new call by its hash, also from the same number', () => {
    const c = new CallTracker();
    expect([c.report(1, A, 'a1'), c.report(1, A, 'a1'), c.report(1, A, 'a2'), c.report(1, B, 'b1'), c.id, c.number]).toEqual([true, false, true, true, 3, B]);
  });
  it('takes the same hash after an empty box for the same call', () => {
    const c = new CallTracker();
    c.report(1, A, 'a1');
    c.report(1, '', '');
    expect([c.number, c.report(1, A, 'a1'), c.number, c.id]).toEqual(['', false, A, 1]);
  });
  it('ignores a number without a hash', () => {
    const c = new CallTracker();
    expect([c.report(1, A, ''), c.number, c.id]).toEqual([false, '', 0]);
    c.report(1, A, 'a1');
    expect([c.report(1, B, ''), c.number, c.id]).toEqual([false, A, 1]);
  });
  it('counts one call once when several tabs report it, however late', () => {
    const c = new CallTracker();
    c.report(1, A, 'a1');
    expect(c.report(2, A, 'a1')).toBe(false);
    c.report(1, B, 'b1');
    expect([c.report(3, A, 'a1'), c.number, c.id]).toEqual([false, B, 2]);
    c.report(3, '', '');
    c.report(2, '', '');
    expect([c.number, c.report(2, B, 'b1'), c.id]).toEqual([B, false, 2]);
    c.report(1, '', '');
    expect([c.number, c.report(3, B, 'b1'), c.number, c.id]).toEqual(['', false, '', 2]);
  });
  it('drops the number once the last tab that knew the call is closed, and takes it back from a reopened one', () => {
    const c = new CallTracker();
    c.report(1, A, 'a1');
    c.report(2, A, 'a1');
    c.tabClosed(1);
    expect(c.number).toBe(A);
    c.tabClosed(2);
    expect(c.number).toBe('');
    expect([c.report(3, A, 'a1'), c.number, c.id]).toEqual([false, A, 1]);
  });
});
