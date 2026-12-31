import type { VettingField } from '../types/index.js';
import { resolveMpesaPastedFieldValue, resultOf, type MpesaTxnItem, type ParsedMpesaResult } from './parser.js';
import { AND, codesIn } from './pick.js';

/** A copied statement with more rows than this is a whole page, not the transactions the customer asked about. */
const MOST = 3;
const CODE_KEYS = ['tid', 'receiptNumber'];
/** The details that belong to one transaction. The others are about the customer. */
const TXN_KEYS = [...CODE_KEYS, 'amount', 'dateTime', 'completionTime', 'recipient', 'otherParty', 'recipientNumber', 'recipientName', 'orgName', 'type'];
/** Two transactions can be for the same amount, but one person named twice says nothing new. */
const ONCE = ['tid', 'receiptNumber', 'recipient', 'recipientName', 'orgName', 'type'];

export interface MpesaFill {
  /** The new text of each box that changes. */
  changes: Record<string, string>;
  /** How many transactions were left out. */
  left: number;
}

/**
 * Puts copied M-PESA transactions in all the boxes they belong in. Boxes that have something keep it, except the one that was
 * pasted in. When the form already has another transaction, the new one is added to it.
 */
export function fillFromMpesa(fields: VettingField[], values: Record<string, string | undefined>, target: VettingField, parsed: ParsedMpesaResult): MpesaFill {
  const codeBox = fields.find(f => CODE_KEYS.includes(f.mpesaTxn ?? ''));
  const only = resolveMpesaPastedFieldValue(target, parsed);
  if (!codeBox || !target.mpesaTxn) return { changes: only ? { [target.id]: only } : {}, left: 0 };

  const used = parsed.transactions.length > MOST ? parsed.transactions.slice(0, 1) : parsed.transactions;
  const had = codesIn(values[codeBox.id] ?? '');
  const fresh = used.filter(t => !had.includes(t.tid));
  const isAdding = had.length > 0 && fresh.length > 0;
  const read = (f: VettingField, all: MpesaTxnItem[]) => all.flatMap(t => resolveMpesaPastedFieldValue(f, resultOf([t])) ?? []);

  const changes: Record<string, string> = {};
  for (const f of fields) {
    const key = f.mpesaTxn;
    const now = (values[f.id] ?? '').trim();
    if (!key || f.itemType === 'policy' || (f.caller && f !== target)) continue;
    let next = '';
    if (!TXN_KEYS.includes(key)) {
      if (!now || f === target) next = resolveMpesaPastedFieldValue(f, parsed) ?? '';
    } else if (isAdding && now) {
      if (!f.phone) next = join(key, [...now.split(AND), ...read(f, fresh)]);
    } else if (!now || f === target) {
      const all = read(f, isAdding ? fresh : used);
      next = f.phone ? all[0] ?? '' : join(key, all);
    }
    if (next && next !== now) changes[f.id] = next;
  }
  return { changes, left: parsed.transactions.length - used.length };
}

const join = (key: string, all: string[]): string => (ONCE.includes(key) ? [...new Set(all)] : all).join(AND);
