import type { VettingField } from '../types/index.js';
import { cleanPhone, phoneLength } from './field-length.js';
import { codesIn } from './pick.js';

/** The most characters that can still be an answer. */
const MOST = 100;
const MOST_IN_NAME = 60;
const MOST_IN_AMOUNT = 30;

const compact = (s: string): string => s.replace(/[\s-]/g, '');
const isPhone = (s: string): boolean => {
  if (/[^\d\s()+.-]/.test(s)) return false;
  const d = cleanPhone(s);
  return d.length === phoneLength(d) && /^(\+254|254|0)?[17]\d{8}$/.test(d);
};

/** A short reason when the text clearly does not belong in the field, or '' when it may. */
export function pasteProblem(it: Pick<VettingField, 'phone' | 'kind' | 'multiline' | 'mpesaTxn'> | null | undefined, text: string): string {
  const value = compact(text);
  if (it?.phone) return isPhone(text) ? '' : 'Not a phone number';
  switch (it?.kind) {
    case 'id': return /^(\d{7,8}|[A-Z]{1,3}\d{5,9}[A-Z]?)$/i.test(value) ? '' : 'Not an ID number';
    case 'year': return /^(19|20)\d\d$/.test(value) ? '' : 'Not a year';
    // A SIM serial, or the 15 digit IMSI that starts with Kenya's code.
    case 'serial': return /^(\d{19,20}|639\d{12})$/.test(value) ? '' : 'Not a SIM serial';
    case 'name': return /\p{L}{2}/u.test(text) && text.length <= MOST_IN_NAME ? '' : 'Not a name';
    case 'money':
      if (isPhone(text) && !/^[17]\d{8}$/.test(value)) return 'Looks like a phone';
      return /\d/.test(value) && text.length <= MOST_IN_AMOUNT ? '' : 'Not an amount';
    case 'txn': return codesIn(text).length ? '' : 'Not an M-PESA code';
    default: return (it?.multiline && !it.mpesaTxn) || text.length <= MOST ? '' : 'Too long for this';
  }
}
