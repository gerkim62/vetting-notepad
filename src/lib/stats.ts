/**
 * Counts of what is copied and which features are used. Only a date, an hour, an item, an action and a number are kept,
 * where an item is an id from the default settings. Names, numbers and anything typed never get here: whatever the
 * settings do not know is counted as `OWN`.
 */
export type StatGroup = 'vet' | 'note' | 'diy' | 'result' | 'decline' | 'feature';
export interface Count { group: StatGroup; id: string; action: string }
export interface Day {
  /** `group/id/action` and how often. */
  counts: Record<string, number>;
  /** Requests by hour, '0' to '23'. */
  hours: Record<string, number>;
}
/** By date, as 2026-12-23. */
export type Stats = Record<string, Day>;
export type StatNames = Record<StatGroup, Record<string, string>>;

export const OWN = 'own';
export const KEEP_DAYS = 90;
const GROUPS: Record<StatGroup, string> = {
  vet: 'Vet', note: 'Note', diy: 'DIY', result: 'Vet result', decline: 'Decline reason', feature: 'Feature'
};

const isGroup = (x: unknown): x is StatGroup => typeof x === 'string' && x in GROUPS;
const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const two = (n: number): string => String(n).padStart(2, '0');
export const dateOf = (d: Date): string => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
/** The date `ago` days before `d`. Noon, so that no clock change can move it to another day. */
const daysBefore = (d: Date, ago: number): string => dateOf(new Date(d.getFullYear(), d.getMonth(), d.getDate() - ago, 12));

function readCounts(x: unknown): Record<string, number> {
  if (!isRecord(x)) return {};
  return Object.fromEntries(Object.entries(x).flatMap(([key, n]) => (typeof n === 'number' && Number.isInteger(n) && n > 0 ? [[key, n]] : [])));
}

/** Reads what was saved, without days that are too old. */
export function readStats(saved: unknown, now: Date): Stats {
  if (!isRecord(saved)) return {};
  const oldest = daysBefore(now, KEEP_DAYS - 1);
  return Object.fromEntries(Object.entries(saved).flatMap(([date, day]) =>
    (/^\d{4}-\d\d-\d\d$/.test(date) && date >= oldest && isRecord(day) ? [[date, { counts: readCounts(day.counts), hours: readCounts(day.hours) }]] : [])));
}

export interface StatsStorage {
  /** Both must fail when they fail: an empty answer would replace everything that was counted. */
  load: () => Promise<unknown>;
  save: (stats: Stats) => Promise<unknown>;
  now?: () => Date;
  onError?: (err: unknown) => void;
}

interface Change extends Count { date: string; by: number; hour?: number }

/** Saves counts in the background. Nothing here can fail for, or be waited for by, the one who calls `add`. */
export class StatsBook {
  private waiting: Change[] = [];
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly names: StatNames, private readonly storage: StatsStorage) {}

  private now(): Date { return this.storage.now?.() ?? new Date(); }

  /** Counts something once, today. `request` is for something a customer asked for. Returns the date it was counted on. */
  add(counts: Count[], request = false): string {
    const now = this.now();
    const date = dateOf(now);
    this.change(counts.map((c, i) => ({ ...c, date, by: 1, hour: request && i === 0 ? now.getHours() : undefined })));
    return date;
  }

  /** Replaces what was counted on `date`, for a vet that ended differently in the end. */
  replace(date: string, before: Count[], after: Count[]): void {
    this.change([...before.map(c => ({ ...c, date, by: -1 })), ...after.map(c => ({ ...c, date, by: 1 }))]);
  }

  private change(changes: Change[]): void {
    const isFirst = this.waiting.length === 0;
    this.waiting.push(...changes.map(c => ({ ...c, id: Object.hasOwn(this.names[c.group], c.id) ? c.id : OWN })));
    if (isFirst && changes.length) void this.update(stats => this.apply(stats)).catch(err => this.storage.onError?.(err));
  }

  private apply(stats: Stats): void {
    for (const { date, group, id, action, by, hour } of this.waiting.splice(0)) {
      const day = (stats[date] ??= { counts: {}, hours: {} });
      const key = `${group}/${id}/${action}`;
      const count = (day.counts[key] ?? 0) + by;
      if (count > 0) day.counts[key] = count;
      else delete day.counts[key];
      if (hour !== undefined) day.hours[hour] = (day.hours[hour] ?? 0) + 1;
    }
  }

  /** One at a time, also when the notepad is open twice. */
  private update(edit: (stats: Stats) => void): Promise<Stats> {
    const run = async (): Promise<Stats> => {
      try {
        const stats = readStats(await this.storage.load(), this.now());
        edit(stats);
        await this.storage.save(stats);
        return stats;
      } catch (err) {
        this.waiting = [];
        throw err;
      }
    };
    const next = this.queue.then(() => (globalThis.navigator?.locks ? navigator.locks.request('vpad-stats', run) : run()));
    this.queue = next.catch(() => {});
    return next;
  }

  /** Everything counted so far. Also deletes the days that are too old. */
  read(): Promise<Stats> { return this.update(() => {}); }

  clear(): Promise<Stats> {
    return this.update(stats => { for (const date of Object.keys(stats)) Reflect.deleteProperty(stats, date); });
  }
}

export interface Ranked { name: string; count: number }
export interface Summary {
  total: number;
  asked: Ranked[];
  passed: number;
  failed: number;
  declined: number;
  reasons: Ranked[];
  guides: { name: string; sent: number; educated: number }[];
  used: Ranked[];
  unused: string[];
  hours: { hour: number; count: number }[];
  /** The hour with the most requests, and the weekday it is mostly on, 0 for Sunday. */
  busiest?: { hour: number; weekday?: number };
}

interface Row { date: string; group: StatGroup; name: string; action: string; count: number }

const OWN_NAMES: Record<StatGroup, string> = {
  vet: 'Your own type', note: 'Your own note', diy: 'Your own SMS', result: 'All vets', decline: 'Your own reason', feature: 'Other'
};

/** The days of a period of `days` that ends today, newest first. */
const datesOf = (stats: Stats, days: number, now: Date): string[] =>
  Array.from({ length: days }, (_, i) => daysBefore(now, i)).filter(date => stats[date]);

/** One row per day and item. Items with the same name are one row. */
function rowsOf(stats: Stats, names: StatNames, days: number, now: Date): Row[] {
  return datesOf(stats, days, now).flatMap(date => {
    const rows = new Map<string, Row>();
    for (const [key, count] of Object.entries(stats[date]?.counts ?? {})) {
      const [group, id = '', action = ''] = key.split('/');
      if (!isGroup(group)) continue;
      const name = names[group][id] ?? OWN_NAMES[group];
      const same = JSON.stringify([group, name, action]);
      const row = rows.get(same) ?? { date, group, name, action, count: 0 };
      row.count += count;
      rows.set(same, row);
    }
    const order = Object.keys(GROUPS);
    return [...rows.values()].sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group) || b.count - a.count);
  });
}

const ranked = (rows: Row[]): Ranked[] => {
  const totals = new Map<string, number>();
  for (const { name, count } of rows) totals.set(name, (totals.get(name) ?? 0) + count);
  return [...totals].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
};
const sum = (list: { count: number }[]): number => list.reduce((n, x) => n + x.count, 0);

function busiestOf(stats: Stats, dates: string[], hours: Ranked[]): Summary['busiest'] {
  const top = hours.reduce<Ranked | undefined>((a, b) => (b.count > (a?.count ?? 0) ? b : a), undefined);
  if (!top) return undefined;
  const weekdays = Array.from({ length: 7 }, () => 0);
  const seen = new Set<number>();
  for (const date of dates) {
    const weekday = new Date(`${date}T12:00`).getDay();
    if (Object.keys(stats[date]?.hours ?? {}).length) seen.add(weekday);
    weekdays[weekday] = (weekdays[weekday] ?? 0) + (stats[date]?.hours[top.name] ?? 0);
  }
  const most = Math.max(...weekdays);
  // "Mostly on Mondays" needs another day to compare with, and no other day that is as busy.
  const clear = seen.size > 1 && weekdays.filter(n => n === most).length === 1;
  return { hour: Number(top.name), weekday: clear ? weekdays.indexOf(most) : undefined };
}

export function summarize(stats: Stats, names: StatNames, days: number, now: Date): Summary {
  const rows = rowsOf(stats, names, days, now);
  const of = (group: StatGroup, action?: string) => rows.filter(r => r.group === group && (!action || r.action === action));
  const guideAsk = (r: Row): Row => ({ ...r, name: / PUK$/.test(r.name) ? r.name : `${r.name.replace(/^DIY /, '')} DIY` });
  const asked = ranked([...of('vet'), ...of('note'), ...of('diy').map(guideAsk)]);
  const used = ranked(of('feature'));
  const sent = new Map(ranked(of('diy', 'sent')).map(x => [x.name, x.count]));
  const educated = new Map(ranked(of('diy', 'educated')).map(x => [x.name, x.count]));

  const dates = datesOf(stats, days, now);
  const byHour = ranked(dates.flatMap(date => Object.entries(stats[date]?.hours ?? {}).map(([hour, count]) =>
    ({ date, group: 'vet' as const, name: hour, action: '', count })))).sort((a, b) => Number(a.name) - Number(b.name));
  // A normal working day, and more when there was work outside it.
  const first = Math.min(7, ...byHour.map(h => Number(h.name)));
  const last = Math.max(19, ...byHour.map(h => Number(h.name)));
  const counts = new Map(byHour.map(h => [Number(h.name), h.count]));

  return {
    total: sum(asked), asked, used,
    passed: sum(of('result', 'passed')), failed: sum(of('result', 'failed')), declined: sum(of('result', 'declined')),
    reasons: ranked(of('decline')),
    guides: ranked(of('diy')).map(({ name }) => ({ name, sent: sent.get(name) ?? 0, educated: educated.get(name) ?? 0 })),
    unused: Object.values(names.feature).filter(name => !used.some(u => u.name === name)),
    hours: Array.from({ length: last - first + 1 }, (_, i) => ({ hour: first + i, count: counts.get(first + i) ?? 0 })),
    busiest: busiestOf(stats, dates, byHour)
  };
}

/** A cell that starts like a formula would be run by a spreadsheet, so it gets an apostrophe in front. */
function cell(text: string | number): string {
  const safe = typeof text === 'string' && /^[=+\-@\t\r]/.test(text) ? `'${text}` : String(text);
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export function toCsv(stats: Stats, names: StatNames, days: number, now: Date): string {
  const rows = rowsOf(stats, names, days, now).map(r =>
    [r.date, GROUPS[r.group], r.name, r.action.charAt(0).toUpperCase() + r.action.slice(1), r.count]);
  return [['date', 'group', 'item', 'action', 'count'], ...rows].map(row => row.map(cell).join(',')).join('\r\n');
}
