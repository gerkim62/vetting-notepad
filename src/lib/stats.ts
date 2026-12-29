/**
 * Counts of what is copied, how forms are filled and which features are used. Only a date, an hour, an item, an action
 * and a number are kept, where an item is an id from the default settings and an action is one from `ACTIONS`. Names,
 * numbers and anything typed never get here: an item that the settings do not know is counted as `OWN`, and an unknown
 * action is not counted. Hours are only kept for requests as a whole, never with a type or a result.
 */
type NamedGroup = 'vet' | 'note' | 'diy' | 'result' | 'decline' | 'feature';
/** Counted by vetting type. */
type TypeGroup = 'end' | 'time' | 'trace' | 'next' | 'before' | 'switch';
type FixedGroup = 'effort' | 'undo' | 'event' | 'swapRun';
export type StatGroup = NamedGroup | TypeGroup | FixedGroup | 'field' | 'ui';
/** `n` is for something that is added up, such as clicks. Without it, it counts once. */
export interface Count { group: StatGroup; id: string; action: string; n?: number }
export interface Day {
  /** `group/id/action` and how often. */
  counts: Record<string, number>;
  /** Requests by hour, '0' to '23'. */
  hours: Record<string, number>;
}
/** By date, as 2026-12-23. */
export type Stats = Record<string, Day>;
/** `field` has ids like `type.field`. `ui` has the versions of the screen. */
export type StatNames = Record<NamedGroup, Record<string, string>> & Partial<Record<'field' | 'ui', Record<string, string>>>;

export const OWN = 'own';
export const KEEP_DAYS = 90;
/** The most that is kept. When it is full, the oldest day goes first. */
export const MAX_BYTES = 1_048_576;
const GROUPS: Record<StatGroup, string> = {
  vet: 'Vet', note: 'Note', diy: 'DIY', result: 'Vet result', decline: 'Decline reason', feature: 'Feature',
  end: 'Result by type', time: 'Time to first copy (includes talking)', trace: 'Vets by type', field: 'Field', next: 'First action after copy',
  before: 'Last thing before clearing without copying',   switch: 'Type switched before copying', effort: 'Fields typed', undo: 'Undo', event: 'Event', swapRun: 'Swap in 360', ui: 'Screen version'
};
const ENDS = { passed: 'Passed', failed: 'Failed', declined: 'Declined' };
/** Everything that may be saved as an action, with its name. A switch has the id of the other type instead. */
const ACTIONS: Record<Exclude<StatGroup, 'switch'>, Record<string, string>> = {
  vet: { copied: 'Copied' }, note: { copied: 'Copied' }, diy: { sent: 'Sent', educated: 'Educated' },
  result: ENDS, decline: { declined: 'Declined' }, feature: { used: 'Used' },
  end: { ...ENDS, unfinished: 'Unfinished' },
  time: { under1: 'Under 1 min', '1to2': '1-2 min', '2to4': '2-4 min', '4to10': '4-10 min', over10: 'Over 10 min (may be left open)' },
  trace: { vets: 'Vets', recopied: 'Copied again after a change', cleared: 'Cleared without copying', clearedNewCall: 'Cleared without copying (new customer)',
    clicks: 'Clicks before the first copy, added up', clickVets: 'Vets with clicks counted' },
  field: {
    from360: 'From 360', pasted: 'Pasted', typed: 'Typed', said: 'Customer said', used360: 'Offered by 360 and used', fromnote: 'From a pasted note', carried: 'From another type',
    changed: 'Changed before first copy', failed: 'Failed', early: 'Answered before a field above', late: 'Answered after a field below',
    failed360: 'Failed by 360', same360: 'Same as the line in 360', other360: 'Not the line in 360', blank: 'Blank', blank360: 'Blank, with a line open in 360',
    blocked: 'Paste refused'
  },
  next: { sms: 'SMS', note: 'Quick note', switch: 'Other type', edit: 'Edit', clear: 'Clear', other: 'Something else', none: 'None or not seen' },
  before: { sms: 'SMS', note: 'Quick note', swapRun: 'Swap', decline: 'Decline opened', other: 'Only answers' },
  effort: { vets: 'Vets', recopied: 'Copied again after a change' },
  undo: { used: 'Used' }, event: { happened: 'Happened' }, ui: { vets: 'Vets' },
  swapRun: {
    none: 'No window open', calling: 'Calling number', callerChecks: 'Checks of the calling number', lineChecks: 'Checks of the line', answers: 'Answers',
    form: 'Swap form', received: 'Request received', result: 'Result', other: 'Another window'
  }
};
const FIXED: Record<FixedGroup, Record<string, string>> = {
  effort: { typed0: 'None', typed1to2: '1-2 fields', typed3up: '3 or more fields' },
  undo: { clear: 'Clear', newCall: 'Cleared for a new caller', send: 'Send from 360', paste: 'Pasted anyway' },
  event: {
    autoClear: 'Cleared by the countdown', declineCancel: 'Decline opened, no reason picked',
    lineReminder: 'Copied with a blank line, reminder shown', lineAdded: 'Blank line added from the reminder', toUpgrade: 'Switched to Upgrade from the offer'
  },
  swapRun: {
    started: 'Started', waited: 'Waited for an answer', comment: 'Asked about a Key Comment', stopped: 'Stopped by you', left: 'Could not go on', failed: 'A check did not pass',
    sent: 'Sent with Send swap', sentAuto: 'Sent by itself', byHand: 'Sent in 360 by hand', swapped: 'Swapped', refused: 'Refused by 360', unsure: 'Sent, result not seen',
    home: 'Home clicked after a swap', home360: 'Home clicked in 360 after a swap', clicks: 'Clicks made for you'
  }
};
const TYPE_GROUPS = new Set<StatGroup>(['end', 'time', 'trace', 'next', 'before', 'switch']);

/** The known ids of a group, with their names. */
function namesOf(names: StatNames, group: StatGroup): Record<string, string> {
  if (TYPE_GROUPS.has(group)) return names.vet;
  const all: Partial<Record<StatGroup, Record<string, string>>> = { ...names, ...FIXED };
  return all[group] ?? {};
}
const known = (list: Record<string, string>, id: string): string => (Object.hasOwn(list, id) ? id : OWN);
/** The name of an action, or nothing when it may not be saved or shown. */
function actionName(names: StatNames, group: StatGroup, action: string): string | undefined {
  if (group === 'switch') return `To ${names.vet[known(names.vet, action)] ?? OWN_NAMES.vet}`;
  return Object.hasOwn(ACTIONS[group], action) ? ACTIONS[group][action] : undefined;
}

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

export const bytesOf = (stats: Stats): number => new TextEncoder().encode(JSON.stringify(stats)).length;

/** Drops the oldest days until the rest fits. Today always stays. */
function makeRoom(stats: Stats, now: Date): void {
  const today = dateOf(now);
  let bytes = bytesOf(stats);
  for (const date of Object.keys(stats).filter(d => d < today).sort()) {
    if (bytes <= MAX_BYTES) return;
    Reflect.deleteProperty(stats, date);
    bytes = bytesOf(stats);
  }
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
    this.change(counts.map((c, i) => ({ ...c, date, by: c.n ?? 1, hour: request && i === 0 ? now.getHours() : undefined })));
    return date;
  }

  /** Replaces what was counted on `date`, for a vet that ended differently in the end. */
  replace(date: string, before: Count[], after: Count[]): void {
    this.change([...before.map(c => ({ ...c, date, by: -(c.n ?? 1) })), ...after.map(c => ({ ...c, date, by: c.n ?? 1 }))]);
  }

  private change(changes: Change[]): void {
    const isFirst = this.waiting.length === 0;
    const allowed = changes.filter(c => actionName(this.names, c.group, c.action) !== undefined).map(c => ({
      ...c, id: known(namesOf(this.names, c.group), c.id), action: c.group === 'switch' ? known(this.names.vet, c.action) : c.action
    }));
    this.waiting.push(...allowed);
    if (isFirst && allowed.length) void this.update(stats => this.apply(stats)).catch(err => this.storage.onError?.(err));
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
        makeRoom(stats, this.now());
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
  /** Swaps in View 360. `saved` is what it clicked, less what the agent clicked for it. */
  swap: { started: number; swapped: number; failed: number; stopped: number; left: number; saved: number };
  hours: { hour: number; count: number }[];
  /** The hour with the most requests, and the weekday it is mostly on, 0 for Sunday. */
  busiest?: { hour: number; weekday?: number };
}

/** `outOf` is how many times it could have happened, when that is known. */
interface Row { date: string; group: StatGroup; name: string; action: string; count: number; outOf?: number }

export interface FieldStats { name: string; counts: Record<string, number> }
/** One vetting type over a period. The counts are by action. */
export interface TypeStats {
  name: string;
  vets: number;
  end: Record<string, number>;
  time: Record<string, number>;
  trace: Record<string, number>;
  next: Record<string, number>;
  before: Record<string, number>;
  fields: FieldStats[];
}

const OWN_NAMES: Record<StatGroup, string> = {
  vet: 'Your own type', note: 'Your own note', diy: 'Your own SMS', result: 'All vets', decline: 'Your own reason', feature: 'Other',
  end: 'Your own type', time: 'Your own type', trace: 'Your own type', next: 'Your own type', before: 'Your own type', switch: 'Your own type',
  field: 'Your own field', effort: 'Other', undo: 'Other', event: 'Other', swapRun: 'Other', ui: 'Other'
};

const SOURCES = ['from360', 'pasted', 'typed', 'said', 'used360', 'fromnote', 'carried'];
/** What can be true of a field once in each vet. */
const ONCE = new Set([...SOURCES, 'failed', 'failed360', 'same360', 'other360', 'blank', 'blank360']);
/** The actions in `group` that add up to how many times `action` could have happened, or nothing when that is not known. */
function outOfActions(group: StatGroup, action: string): string[] | undefined {
  if (group === 'end' || group === 'time' || group === 'next' || group === 'before') return Object.keys(ACTIONS[group]);
  if (group === 'effort' && action === 'recopied') return ['vets'];
  if (group === 'trace' && action === 'recopied') return ['vets'];
  if (group === 'trace' && action.startsWith('cleared')) return ['vets', 'cleared', 'clearedNewCall'];
  if (group === 'field' && action === 'changed') return SOURCES;
  if (group === 'field' && (action === 'early' || action === 'late')) return ['pasted', 'typed', 'said', 'used360'];
  return undefined;
}
function outOf(counts: Record<string, number>, group: StatGroup, id: string, action: string): number | undefined {
  const add = (key: string, actions: string[]) => actions.reduce((n, a) => n + (counts[`${key}/${a}`] ?? 0), 0);
  // A type may have several fields of the agent's own, which are counted as one.
  if (group === 'field' && id === OWN) return undefined;
  if (group === 'field' && ONCE.has(action)) return counts[`trace/${id.split('.')[0]}/vets`];
  const actions = outOfActions(group, action);
  return actions && add(`${group}/${id}`, actions);
}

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
      if (actionName(names, group, action) === undefined) continue;
      const list = namesOf(names, group);
      const name = (Object.hasOwn(list, id) ? list[id] : undefined) ?? OWN_NAMES[group];
      const same = JSON.stringify([group, name, action]);
      const row = rows.get(same) ?? { date, group, name, action, count: 0 };
      row.count += count;
      const most = outOf(stats[date]?.counts ?? {}, group, id, action);
      if (most !== undefined) row.outOf = (row.outOf ?? 0) + most;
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

/** What is known about each vetting type, the most used first. Only days since this is counted have any. */
export function typesOf(stats: Stats, names: StatNames, days: number, now: Date): TypeStats[] {
  const types = new Map<string, TypeStats>();
  const fields = new Map<string, FieldStats>();
  for (const date of datesOf(stats, days, now)) {
    for (const [key, count] of Object.entries(stats[date]?.counts ?? {})) {
      const [group, id = '', action = ''] = key.split('/');
      if (!isGroup(group) || actionName(names, group, action) === undefined) continue;
      const isField = group === 'field';
      if (!isField && group !== 'end' && group !== 'time' && group !== 'trace' && group !== 'next' && group !== 'before') continue;
      const typeId = isField ? id.split('.')[0] ?? '' : id;
      if (isField && !names.field?.[id]) continue;
      const type = types.get(typeId) ?? { name: names.vet[typeId] ?? OWN_NAMES.vet, vets: 0, end: {}, time: {}, trace: {}, next: {}, before: {}, fields: [] };
      types.set(typeId, type);
      let into: Record<string, number>;
      if (isField) {
        const field = fields.get(id) ?? { name: (names.field?.[id] ?? '').slice(type.name.length + 2), counts: {} };
        if (!fields.has(id)) type.fields.push(field);
        fields.set(id, field);
        into = field.counts;
      } else into = type[group];
      into[action] = (into[action] ?? 0) + count;
    }
  }
  const order = Object.keys(names.field ?? {}).map(id => fields.get(id));
  for (const type of types.values()) {
    type.vets = type.trace.vets ?? 0;
    type.fields.sort((a, b) => order.indexOf(a) - order.indexOf(b));
  }
  return [...types.values()].sort((a, b) => b.vets - a.vets);
}

export function summarize(stats: Stats, names: StatNames, days: number, now: Date): Summary {
  const rows = rowsOf(stats, names, days, now);
  const of = (group: StatGroup, action?: string) => rows.filter(r => r.group === group && (!action || r.action === action));
  const guideAsk = (r: Row): Row => ({ ...r, name: / PUK$/.test(r.name) ? r.name : `${r.name.replace(/^DIY /, '')} DIY` });
  const asked = ranked([...of('vet'), ...of('note'), ...of('diy').map(guideAsk)]);
  const used = ranked(of('feature'));
  const sent = new Map(ranked(of('diy', 'sent')).map(x => [x.name, x.count]));
  const educated = new Map(ranked(of('diy', 'educated')).map(x => [x.name, x.count]));

  const swaps = new Map(ranked(of('swapRun')).map(x => [x.name, x.count]));
  const swap = (id: string): number => swaps.get(FIXED.swapRun[id] ?? '') ?? 0;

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
    swap: {
      started: swap('started'), swapped: swap('swapped'), failed: swap('failed'), stopped: swap('stopped'), left: swap('left'),
      saved: Math.max(0, swap('clicks') - swap('started') - swap('sent'))
    },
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
  /** The version of the screen on a day. A day with two of them says nothing about either. */
  const versionOn = (date: string): string => {
    const seen = Object.keys(stats[date]?.counts ?? {}).filter(key => key.startsWith('ui/')).map(key => key.split('/')[1] ?? '');
    return seen.length > 1 ? 'mixed' : seen[0] ?? '';
  };
  const rows = rowsOf(stats, names, days, now).map(r =>
    [r.date, GROUPS[r.group], r.name, actionName(names, r.group, r.action) ?? '', r.count, r.outOf ?? '', versionOn(r.date)]);
  return [['date', 'group', 'item', 'action', 'count', 'out_of', 'ui'], ...rows].map(row => row.map(cell).join(',')).join('\r\n');
}
