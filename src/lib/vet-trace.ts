import type { Count } from './stats.js';

/** How the value of a field first arrived. */
export type How = 'from360' | 'pasted' | 'typed' | 'said' | 'used360' | 'fromnote' | 'carried';
interface FieldTrace { how: How; isSettled: boolean; isChanged: boolean }
interface FormTrace { start: number; fields: Map<string, FieldTrace> }

/** What a form holds when it is copied: ids only. */
export interface CopiedForm {
  /** Fields in the order of the screen. */
  shown: string[];
  filled: Set<string>;
  failed: Set<string>;
  /** Those of them that View 360 failed, not the agent. */
  failedBy360?: Set<string>;
}

const MINUTE = 60_000;
const BY_HAND: readonly How[] = ['pasted', 'typed', 'said', 'used360'];

export const timeBand = (ms: number): string => {
  const minutes = ms / MINUTE;
  if (minutes < 1) return 'under1';
  if (minutes < 2) return '1to2';
  if (minutes < 4) return '2to4';
  return minutes < 10 ? '4to10' : 'over10';
};
const effortOf = (typed: number): string => (typed === 0 ? 'typed0' : typed < 3 ? 'typed1to2' : 'typed3up');

/**
 * Remembers how the forms were filled until they are copied, in memory only. It knows ids and never sees a value.
 * What comes out is a list of counts, without a time or an order.
 */
export class VetTrace {
  /** By type. The fields of a form are in the order in which they were first answered. */
  private forms = new Map<string, FormTrace>();
  /** The agent's clicks in each type. They do not start its time. */
  private clicks = new Map<string, number>();

  constructor(private readonly now: () => number = () => Date.now()) {}

  /** The first thing that happens in a form starts its time. */
  begin(typeId: string): FormTrace {
    const form = this.forms.get(typeId) ?? { start: this.now(), fields: new Map<string, FieldTrace>() };
    this.forms.set(typeId, form);
    return form;
  }

  click(typeId: string): void { this.clicks.set(typeId, (this.clicks.get(typeId) ?? 0) + 1); }

  /** Something other than the agent's own input filled a field. What the agent gave before stays theirs. */
  fill(typeId: string, fieldId: string, how: How): void {
    const { fields } = this.begin(typeId);
    if (!fields.has(fieldId)) fields.set(fieldId, { how, isSettled: true, isChanged: false });
  }

  /** The agent gave or edited an answer. Editing one that was already finished is a change. */
  touch(typeId: string, fieldId: string, how: How): void {
    const { fields } = this.begin(typeId);
    const field = fields.get(fieldId);
    if (!field) fields.set(fieldId, { how, isSettled: how !== 'typed', isChanged: false });
    else if (field.isSettled) field.isChanged = true;
  }

  /** The agent left the field with an answer in it. */
  settle(typeId: string, fieldId: string): void {
    const field = this.forms.get(typeId)?.fields.get(fieldId);
    if (field) field.isSettled = true;
  }

  /** Returns a function that makes one field as it is now again. */
  rememberField(typeId: string, fieldId: string): () => void {
    const field = this.forms.get(typeId)?.fields.get(fieldId);
    const old = field && { ...field };
    return () => {
      const fields = this.forms.get(typeId)?.fields;
      if (old) fields?.set(fieldId, old);
      else fields?.delete(fieldId);
    };
  }

  /** Returns a function that makes everything as it is now again. */
  remember(): () => void {
    const forms = structuredClone(this.forms);
    const clicks = new Map(this.clicks);
    return () => {
      this.forms = structuredClone(forms);
      this.clicks = new Map(clicks);
    };
  }

  drop(typeId: string): void {
    this.forms.delete(typeId);
    this.clicks.delete(typeId);
  }
  reset(): void {
    this.forms.clear();
    this.clicks.clear();
  }

  /** The counts of a form that is copied for the first time, and the id its effort is counted under. */
  finish(typeId: string, { shown, filled, failed, failedBy360 }: CopiedForm): { counts: Count[]; effort: string } {
    const form = this.forms.get(typeId);
    const answered = [...(form?.fields ?? [])].filter(([id]) => filled.has(id));
    const byHand = answered.filter(([, f]) => BY_HAND.includes(f.how)).map(([id]) => id);
    const effort = effortOf(answered.filter(([, f]) => f.how === 'typed').length);
    const ofField = (fieldId: string, action: string): Count => ({ group: 'field', id: `${typeId}.${fieldId}`, action });
    const counts: Count[] = [
      { group: 'trace', id: typeId, action: 'vets' },
      { group: 'trace', id: typeId, action: 'clickVets' },
      { group: 'trace', id: typeId, action: 'clicks', n: this.clicks.get(typeId) ?? 0 },
      { group: 'effort', id: effort, action: 'vets' }
    ];
    if (form) counts.push({ group: 'time', id: typeId, action: timeBand(this.now() - form.start) });
    for (const [id, field] of answered) {
      counts.push(ofField(id, field.how));
      if (field.isChanged) counts.push(ofField(id, 'changed'));
    }
    for (const [i, id] of byHand.entries()) {
      const place = shown.indexOf(id);
      if (byHand.slice(i + 1).some(later => shown.indexOf(later) < place)) counts.push(ofField(id, 'early'));
      if (byHand.slice(0, i).some(sooner => shown.indexOf(sooner) > place)) counts.push(ofField(id, 'late'));
    }
    for (const id of shown) {
      if (!failed.has(id)) continue;
      counts.push(ofField(id, 'failed'));
      if (failedBy360?.has(id)) counts.push(ofField(id, 'failed360'));
    }
    return { counts, effort };
  }
}
