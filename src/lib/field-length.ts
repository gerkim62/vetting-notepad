import type { VettingField } from '../types/index.js';
import { partsOf } from './pick.js';

type LengthRule = Pick<VettingField, 'len' | 'lenAlt' | 'phone' | 'kind'>;
export type LengthState = 'none' | 'short' | 'ok' | 'over';

/** Phone length by first characters: 07… = 10, 7… or 1… = 9, 254… = 12, +254… = 13 with the plus. */
export function phoneLength(value: string): number {
  if (value.startsWith('+')) return 13;
  if (value.startsWith('2')) return 12;
  if (/^[17]/.test(value)) return 9;
  return 10;
}

/** Drops spaces, dashes and anything else that is not part of a phone number. Keeps a leading plus. */
export function cleanPhone(value: string): string {
  const v = value.trim();
  return (v.startsWith('+') ? '+' : '') + v.replace(/\D/g, '');
}

/** The length to aim for, given what has been typed so far. 0 means no guide. */
export function expectedLength(it: LengthRule, value: string): number {
  if (it.phone) return phoneLength(value);
  if (it.lenAlt?.includes(value.length)) return value.length;
  return it.len || 0;
}

export function lengthState(it: LengthRule, value: string): LengthState {
  const want = expectedLength(it, value);
  if (!want || !value) return 'none';
  if (it.kind === 'txn') {
    const lengths = partsOf(value).map(code => code.length);
    return lengths.some(n => n > want) ? 'over' : lengths.length && lengths.every(n => n === want) ? 'ok' : 'short';
  }
  if (value.length === want) return 'ok';
  return value.length > want ? 'over' : 'short';
}

/** True at the full length only, so a 7 digit ID that may still get an 8th digit is not judged early. */
export function isFullLength(it: LengthRule, value: string): boolean {
  return lengthState(it, value) === 'ok' && (!!it.phone || value.length === it.len);
}
