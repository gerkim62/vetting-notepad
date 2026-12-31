import { describe, it, expect } from 'vitest';
import { cleanPhone, expectedLength, isFullLength, lengthState } from '../../src/lib/field-length.js';

describe('field length guide', () => {
  const phone = { len: 10, phone: true };
  const id = { len: 8, lenAlt: [7] };

  it('picks the phone length from the first characters', () => {
    expect(['', '07', '7', '1', '254', '+254'].map(v => expectedLength(phone, v))).toEqual([10, 10, 9, 9, 12, 13]);
  });

  it('accepts 7 or 8 digits for an ID number, but only judges 8 early', () => {
    expect(['123456', '1234567', '12345678', '123456789'].map(v => lengthState(id, v))).toEqual(['short', 'ok', 'ok', 'over']);
    expect([isFullLength(id, '1234567'), isFullLength(id, '12345678')]).toEqual([false, true]);
  });

  it('cleans pasted numbers', () => {
    expect(cleanPhone(' +254 711-111 111')).toBe('+254711111111');
    expect(cleanPhone('(0711) 111 111')).toBe('0711111111');
  });

  it('has no guide without a length', () => {
    expect(lengthState({ len: 0 }, 'abc')).toBe('none');
  });
});
