/** A vetting type as it can be searched for. */
export interface Findable {
  id: string;
  /** The name in the list. */
  short: string;
  name: string;
  /** Other words people use for it. */
  words?: string;
  /** How often it was used. Decides between equally good matches. */
  uses?: number;
}

interface Entry { id: string; uses: number; short: string[]; name: string[]; words: string[]; joined: string[]; initials: string[] }
type Score = (entry: Entry) => number;

/** Words that say nothing about the type, as in "the customer forgot his PIN". */
const FILLERS = new Set('a an the to of for on in with from and i is was has have my his her their customer client caller want wants need needs please'.split(' '));

/** Lower case words. A hyphen joins, so "e-sim" and "esim" are the same. */
const wordsOf = (text: string): string[] => text.toLowerCase().replace(/(?<=[a-z])-(?=[a-z])/g, '').split(/[^a-z0-9]+/).filter(Boolean);
const initialsOf = (words: string[]): string => words.map(w => w[0]).join('');

/** The number of typing mistakes between two words. Two swapped letters are one mistake. */
export function slips(a: string, b: string): number {
  let before: number[] = [];
  let last = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      let least = Math.min((last[j] ?? 0) + 1, (row[j - 1] ?? 0) + 1, (last[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) least = Math.min(least, (before[j - 2] ?? 0) + 1);
      row.push(least);
    }
    before = last;
    last = row;
  }
  return last[b.length] ?? 0;
}

/** Whether `typed` is the start of `word` with a mistake. Short words allow fewer, as nearly everything is close to them. */
function isNear(typed: string, word: string): boolean {
  if (typed.length < 3 || (typed.length === 3 && typed[0] !== word[0])) return false;
  const most = typed.length > 7 ? 2 : 1;
  return [-1, 0, 1].some(by => {
    const start = word.slice(0, typed.length + by);
    return start.length >= 3 && slips(typed, start) <= most;
  });
}

function wordScore({ short, name, words }: Entry, typed: string): number {
  if (short.includes(typed)) return 100;
  if (short[0]?.startsWith(typed)) return 90;
  if (short.some(w => w.startsWith(typed))) return 80;
  if (name.some(w => w.startsWith(typed))) return 60;
  return typed.length > 2 && words.some(w => w.startsWith(typed)) ? 50 : 0;
}

function nearScore(entry: Entry, typed: string): number {
  const exact = wordScore(entry, typed);
  if (exact) return exact;
  const isClose = (w: string) => isNear(typed, w);
  if (entry.short.some(isClose)) return 40;
  if (entry.name.some(isClose)) return 30;
  return entry.words.some(isClose) ? 20 : 0;
}

/** Every word has to match. The average, so that more words are not worth more by themselves. */
function allWords(entry: Entry, typed: string[], score: (entry: Entry, word: string) => number): number {
  const scores = typed.map(w => score(entry, w));
  return scores.every(Boolean) ? scores.reduce((sum, n) => sum + n, 0) / scores.length : 0;
}

/**
 * Finds types the way people look for them: by name, initials or everyday words, in any order and with small typing
 * mistakes. Returns their ids, the best first.
 */
export function findTypes(query: string, types: Findable[]): string[] {
  const said = wordsOf(query);
  const telling = said.filter(w => !FILLERS.has(w));
  const typed = telling.length ? telling : said;
  const joined = typed.join('');
  if (!joined) return [];
  const entries = types.map((t): Entry => {
    const short = wordsOf(t.short);
    const name = wordsOf(t.name);
    return {
      id: t.id, uses: t.uses ?? 0, short, name, words: wordsOf(t.words ?? ''),
      joined: [short.join(''), name.join('')], initials: [initialsOf(short), initialsOf(name)]
    };
  });
  const isInitials = typed.length === 1 && joined.length > 1;
  // Each way is only tried when the ones before it find nothing.
  const ways: Score[] = [
    e => Math.max(
      e.joined.includes(joined) ? 130 : 0,
      e.joined.some(t => t.startsWith(joined)) ? 95 : 0,
      isInitials && e.initials.some(t => t.startsWith(joined)) ? 70 : 0,
      allWords(e, typed, wordScore)
    ),
    e => (joined.length > 1 && e.joined.some(t => t.includes(joined)) ? 1 : 0),
    e => Math.max(allWords(e, typed, nearScore), joined.length > 4 && e.joined.some(t => isNear(joined, t)) ? 35 : 0)
  ];
  for (const score of ways) {
    const found = ranked(entries, score);
    if (found.length) return found.map(f => f.id);
  }
  // A whole sentence: the ones that most of it is about.
  const found = typed.length > 1 ? ranked(entries, e => typed.reduce((sum, w) => sum + nearScore(e, w), 0)) : [];
  return found.filter(f => f.score === found[0]?.score).map(f => f.id);
}

function ranked(entries: Entry[], score: Score): { id: string; score: number }[] {
  return entries.map(e => ({ id: e.id, uses: e.uses, score: score(e) })).filter(f => f.score > 0)
    .sort((a, b) => b.score - a.score || b.uses - a.uses);
}
