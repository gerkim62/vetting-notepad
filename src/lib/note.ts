import type { VettingField, VettingType } from '../types/index.js';
import { DEFAULT_MAX_SECONDARY, itemStatus, tallySecondary } from './tally.js';

/** What the agent has put in one vetting type. */
export interface NoteInput {
  values: Record<string, unknown>;
  status: Record<string, string | null | undefined>;
  /** Field ids in the order they were filled. */
  order?: string[];
  /** Ids of the self-service advice given. */
  diy?: string[];
  outcome?: string;
  /** 2 when the customer had failed before. */
  attempt?: number;
  /** An answer that cannot count for this customer. */
  skip?: (it: VettingField) => boolean;
}

export interface NoteResult {
  kind: 'declined' | 'failed' | 'passed' | '';
  text: string;
}

export interface AutoText {
  policyId?: string;
  outcome?: string;
  attempt?: number;
  diy: string[];
}

const FAILED = 'Vetting failed, confirm details and call back';
const FAILED_AGAIN = 'Vetting failed again, visit RC';
const PRIMARY_FAILED = /^Failed .+, visit RC$/;

export const labelMain = (label: string): string => {
  const main = label.split('//')[0] ?? '';
  return main.trim() || label.trim();
};
export const noteLabel = (it: VettingField): string => it.short || labelMain(it.label);
export const noteName = (t: VettingType): string => t.shortName || t.name || 'Vetting';
/** The top line of a note for a rule that stops the vetting. */
export const policyNote = (it: VettingField): string =>
  it.noteText || `Declined, ${it.violationAdvice || it.info || 'policy rule, visit RC'}`;

const itemsOf = (t: VettingType): VettingField[] => [...(t.required || []), ...(t.optional || [])];
const roleOf = (it: VettingField): string => it.role || 'identifier';
const isVetted = (it: VettingField): boolean => it.isVetting ?? ['primary', 'secondary'].includes(roleOf(it));
const textOf = (n: NoteInput, id: string): string => String(n.values[id] ?? '').trim();
const passedText = (extra?: string): string => (extra ? `Vetting passed, ${extra}` : 'Vetting passed');

/** The rule that stops this vetting, if one is set. */
export const declinedBy = (t: VettingType, status: NoteInput['status']): VettingField | undefined =>
  itemsOf(t).find(it => it.itemType === 'policy' && status[it.id] === 'failed');

/** Declined wins over failed, and failed wins over passed. No text while the vetting is still going on. */
export function noteResult(t: VettingType, n: NoteInput): NoteResult {
  const items = itemsOf(t);
  const policy = declinedBy(t, n.status);
  if (policy) return { kind: 'declined', text: policyNote(policy) };

  const failed = items.filter(it => n.status[it.id] === 'failed');
  const primary = items.filter(it => roleOf(it) === 'primary');
  const failedPrimary = primary.filter(it => failed.includes(it));
  if (failedPrimary.length > 0) return { kind: 'failed', text: `Failed ${failedPrimary.map(noteLabel).join(', ')}, visit RC` };

  const min = t.minSecondary || 0;
  const tally = tallySecondary(t, n.status, n.values, n.skip);
  const enough = tally.passed >= min;
  const requiredFailed = failed.some(it => t.required.includes(it));
  const stop = min === 0 || requiredFailed || !enough || tally.failed >= (t.maxSecondary || DEFAULT_MAX_SECONDARY);
  if (failed.length > 0 && stop) return { kind: 'failed', text: n.attempt === 2 ? FAILED_AGAIN : FAILED };

  if (!enough || primary.some(it => !itemStatus(it, n.status, n.values[it.id]))) return { kind: '', text: '' };
  const outcome = t.outcomes?.find(o => o.id === n.outcome) ?? t.outcomes?.find(o => o.isDefault) ?? t.outcomes?.[0];
  return { kind: 'passed', text: passedText(outcome?.line1Text || t.passedNote) };
}

function itemLine(it: VettingField, n: NoteInput): string {
  const label = noteLabel(it);
  const value = textOf(n, it.id);
  if (it.itemType === 'policy') return '';
  if (it.itemType === 'action') return n.status[it.id] === 'passed' || value === 'Done' ? `${label}: Done` : '';
  if (it.omitDefault && it.defaultValue && value === it.defaultValue.trim() && !n.status[it.id]) return '';
  if (!value) return n.status[it.id] === 'failed' ? `${label}: Failed` : '';
  if (!isVetted(it)) return `${label}: ${value}`;
  return `${label}: ${value}${n.status[it.id] === 'failed' ? ' (Failed)' : n.skip?.(it) ? ' (not counted)' : ''}`;
}

function pairLine(pair: VettingField[], n: NoteInput): string {
  const states = pair.map(it => itemStatus(it, n.status, n.values[it.id]));
  if (pair.length < 2 || !states[0] || states.some(s => s !== states[0])) return '';
  const title = pair[0]?.groupLabel || pair.map(it => labelMain(it.label)).join(' & ');
  const values = pair.map(it => textOf(n, it.id));
  if (values.every(v => !v)) return `${title}: ${states[0] === 'failed' ? 'Failed' : 'Passed'}`;
  const mark = states[0] === 'failed' ? ' (Failed)' : pair.some(it => n.skip?.(it)) ? ' (not counted)' : '';
  return `${title}: ${values.map(v => v || 'None').join(' / ')}${mark}`;
}

/** The note that is copied: the result on the top line, then every answer. The agent's own comment replaces the result. */
export function buildNote(t: VettingType, n: NoteInput): string {
  const items = itemsOf(t);
  const comment = textOf(n, '_comment');
  const advice = (t.diyActions || []).filter(d => n.diy?.includes(d.id)).map(d => d.adviceText || d.label).join(' and ');
  const top = comment || [noteResult(t, n).text, advice].filter(Boolean).join('. ');
  const lines = [top ? `${noteName(t)}: ${top}` : noteName(t)];

  const policy = declinedBy(t, n.status);
  if (comment && policy) lines.push(policyNote(policy));

  const questions = items.filter(isVetted);
  const rest = items.filter(it => !isVetted(it));
  const isAction = (it: VettingField) => ['action', 'policy'].includes(roleOf(it));
  for (const it of [...rest.filter(it => !isAction(it)), ...rest.filter(isAction)]) lines.push(itemLine(it, n));

  const place = (it: VettingField) => {
    const i = n.order?.indexOf(it.id) ?? -1;
    return i < 0 ? Infinity : i;
  };
  const sorted = questions.map((it, i) => ({ it, i, at: place(it) })).sort((a, b) => (a.at === b.at ? a.i - b.i : a.at - b.at)).map(x => x.it);
  const done = new Set<string>();
  for (const it of sorted) {
    if (done.has(it.id)) continue;
    const pair = it.group ? sorted.filter(x => x.group === it.group) : [];
    const line = pairLine(pair, n);
    for (const x of line ? pair : [it]) done.add(x.id);
    lines.push(line || itemLine(it, n));
  }
  return lines.filter(Boolean).join('\n');
}

/** Reads the top line that `buildNote` wrote by itself. Returns null when the agent wrote it. */
export function readAutoText(t: VettingType, text: string): AutoText | null {
  const known: [string, Omit<AutoText, 'diy'>][] = [
    ...itemsOf(t).filter(it => it.itemType === 'policy').flatMap(it =>
      [policyNote(it), ...(it.noteWas || [])].map((text): [string, Omit<AutoText, 'diy'>] => [text, { policyId: it.id }])),
    ...(t.outcomes || []).map((o): [string, Omit<AutoText, 'diy'>] => [passedText(o.line1Text), { outcome: o.id }]),
    [passedText(t.passedNote), {}], [passedText(), {}], [FAILED, {}], [FAILED_AGAIN, { attempt: 2 }],
  ];
  const adviceOnly = readAdvice(t, text);
  if (adviceOnly) return { diy: adviceOnly };
  for (const [start, found] of known.sort((a, b) => b[0].length - a[0].length)) {
    if (text === start) return { ...found, diy: [] };
    const diy = text.startsWith(`${start}. `) ? readAdvice(t, text.slice(start.length + 2)) : null;
    if (diy) return { ...found, diy };
  }
  const dot = text.indexOf(', visit RC. ');
  const head = dot < 0 ? text : text.slice(0, dot + ', visit RC'.length);
  if (!PRIMARY_FAILED.test(head)) return null;
  const labels = itemsOf(t).filter(it => roleOf(it) === 'primary').map(noteLabel);
  if (!head.slice('Failed '.length, -', visit RC'.length).split(', ').every(x => labels.includes(x))) return null;
  const diy = dot < 0 ? [] : readAdvice(t, text.slice(head.length + 2));
  return diy && { diy };
}

function readAdvice(t: VettingType, text: string): string[] | null {
  const ids: string[] = [];
  let left = text;
  while (left) {
    // Notes copied before a rewording are read too. The longest wording that fits is the one that was meant.
    const hit = (t.diyActions || []).filter(d => !ids.includes(d.id))
      .flatMap(d => [d.adviceText || d.label, ...(d.was ?? [])].map(text => ({ id: d.id, text })))
      .filter(x => left.startsWith(x.text)).sort((a, b) => b.text.length - a.text.length)[0];
    if (!hit) return null;
    ids.push(hit.id);
    left = left.slice(hit.text.length);
    if (left && !left.startsWith(' and ')) return null;
    left = left.replace(/^ and /, '');
  }
  return ids.length > 0 ? ids : null;
}
