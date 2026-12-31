/** Questions that several types ask, as lists of field ids. */
export interface SameQuestions {
  /** Lists that say who and what the vetting is about, such as the line. Where two forms differ here, nothing is shared. */
  about: string[][];
  answers: string[][];
}

type Status = string | null | undefined;
export interface FormAnswers {
  /** The ids of the fields this type has. */
  ids: ReadonlySet<string>;
  values: Readonly<Record<string, unknown>>;
  status: Readonly<Record<string, Status>>;
}
export interface Carried { from: string; id: string; value: string; status: Status }

const valueOf = (form: FormAnswers, id: string): string => String(form.values[id] ?? '').trim();
/** An answer as one text, to see later whether the agent changed it. */
export const answerKey = (value: unknown, status: Status): string => JSON.stringify([String(value ?? '').trim(), status || '']);
const EMPTY = answerKey('', null);
/** 0712345678, 712345678 and 254712345678 are the same line. */
const plain = (value: string): string => {
  const digits = value.replace(/\D/g, '');
  return digits.length >= 9 ? digits.slice(-9) : value.toLowerCase();
};

/**
 * What goes along from one form to another of the same customer: only into fields the agent has not answered there.
 * `before` holds what was carried into that form earlier, by field id. Such an answer follows a later change.
 */
export function carryOver(from: FormAnswers, to: FormAnswers, same: SameQuestions, before: ReadonlyMap<string, string>): Carried[] {
  const pairsOf = (lists: string[][]) => lists.flatMap(list => {
    const a = list.find(id => from.ids.has(id));
    const b = list.find(id => to.ids.has(id));
    return a && b ? [{ a, b }] : [];
  });
  const keyIn = (form: FormAnswers, id: string) => answerKey(form.values[id], form.status[id]);
  const isFree = (id: string) => keyIn(to, id) === (before.get(id) ?? EMPTY);

  const about = pairsOf(same.about);
  const isOther = about.some(({ a, b }) => {
    const mine = valueOf(from, a);
    const theirs = valueOf(to, b);
    return mine !== '' && theirs !== '' && !isFree(b) && plain(mine) !== plain(theirs);
  });
  if (isOther) return [];
  return [...about, ...pairsOf(same.answers)].filter(({ a, b }) => isFree(b) && keyIn(from, a) !== keyIn(to, b))
    .map(({ a, b }) => ({ from: a, id: b, value: valueOf(from, a), status: from.status[a] ?? null }));
}
