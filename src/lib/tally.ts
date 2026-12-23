import type { VettingField, VettingType } from '../types/index.js';

export type ItemStatus = 'passed' | 'failed' | null;
export type GroupStatus = ItemStatus | 'partial';
type StatusMap = Record<string, string | null | undefined>;
type ValueMap = Record<string, unknown>;

/** Failed account questions after which vetting stops. A type can override it with `maxSecondary`. */
export const DEFAULT_MAX_SECONDARY = 5;

export interface SecondaryTally {
  passed: number;
  failed: number;
  /** Questions with any answer or mark. A tied group is one question. */
  asked: number;
}

export function itemStatus(it: Partial<VettingField> | null | undefined, st: StatusMap, val: unknown): ItemStatus {
  if (!it?.id) return null;
  if (st[it.id] === 'failed') return 'failed';
  if (st[it.id] === 'passed') return 'passed';
  return String(val ?? '').trim().length > 0 ? 'passed' : null;
}

export function groupStatus(items: VettingField[], st: StatusMap, v: ValueMap): GroupStatus {
  const statuses = items.map(it => itemStatus(it, st, v[it.id]));
  if (statuses.some(s => s === 'failed')) return 'failed';
  if (statuses.length > 0 && statuses.every(s => s === 'passed')) return 'passed';
  return statuses.some(s => s === 'passed') ? 'partial' : null;
}

/** Only real account questions count: not policy flags, checklist actions, or notes such as a contact number. */
export function isCountedSecondary(it: VettingField): boolean {
  if (it.excludeFromCount || it.itemType === 'policy' || it.itemType === 'action') return false;
  return it.role === undefined || it.role === 'secondary';
}

/** `skip` leaves out questions that cannot be used for this customer. A tied group is left out as a whole. */
export function tallySecondary(
  t: Pick<VettingType, 'optional'>, st: StatusMap, v: ValueMap, skip: (it: VettingField) => boolean = () => false
): SecondaryTally {
  const tally: SecondaryTally = { passed: 0, failed: 0, asked: 0 };
  const counted = (t.optional || []).filter(isCountedSecondary);
  const seen = new Set<string>();
  for (const it of counted) {
    if (skip(it)) continue;
    let status: GroupStatus;
    if (it.group) {
      if (seen.has(it.group)) continue;
      seen.add(it.group);
      status = groupStatus(counted.filter(x => x.group === it.group), st, v);
    } else {
      status = itemStatus(it, st, v[it.id]);
    }
    if (status) tally.asked++;
    if (status === 'passed') tally.passed++;
    if (status === 'failed') tally.failed++;
  }
  return tally;
}
