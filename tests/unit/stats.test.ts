import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_BYTES, StatsBook, bytesOf, dateOf, readStats, summarize, toCsv, typesOf, type StatNames, type Stats } from '../../src/lib/stats.js';
import { StatsView } from '../../src/lib/stats-view.js';

const names: StatNames = {
  vet: { swap: 'SIM Swap', key: 'Start Key' }, note: { sr: 'SR raised' }, diy: { rev: '456 Reversal', puk: 'Send PUK' },
  result: { all: 'All vets' }, decline: { aon: 'AON <30d' }, feature: { copy: 'Copy note', quick: 'Quick notes' },
  field: { 'swap.name': 'SIM Swap: Full Names', 'swap.id': 'SIM Swap: ID Number' }, ui: { 1: '1', 2: '2' }
};
const vet = (id = 'swap') => ({ group: 'vet' as const, id, action: 'copied' });
const ended = (action: string) => ({ group: 'result' as const, id: 'all', action });
let now: Date, saved: unknown, book: StatsBook, load: () => Promise<unknown>, save: (s: Stats) => Promise<unknown>;
const onError = vi.fn();
const daysAgo = (n: number) => new Date(2026, 11, 23 - n, 10);
const day = (counts: Record<string, number>, hours: Record<string, number> = {}) => ({ counts, hours });

beforeEach(() => {
  now = daysAgo(0); saved = undefined;
  onError.mockClear();
  load = async () => structuredClone(saved);
  save = async s => { saved = structuredClone(s); };
  book = new StatsBook(names, { load: () => load(), save: s => save(s), now: () => now, onError });
});

describe('counting', () => {
  it('saves only the date, hour, item, action and count', async () => {
    book.add([vet(), ended('passed')], true);
    book.add([vet()], true);
    book.add([{ group: 'feature', id: 'copy', action: 'used' }]);
    await book.read();
    expect(saved).toEqual({ '2026-12-23': day({ 'vet/swap/copied': 2, 'result/all/passed': 1, 'feature/copy/used': 1 }, { 10: 2 }) });
  });
  it('never saves an id it does not know', async () => {
    book.add([vet('JANE 0712000000'), vet('constructor')], true);
    await book.read();
    expect(JSON.stringify(saved)).not.toMatch(/JANE|0712|constructor/);
    expect(summarize(saved as Stats, names, 1, now).asked).toEqual([{ name: 'Your own type', count: 2 }]);
  });
  it('changes how a vet ended on the day it was counted', async () => {
    const date = book.add([vet(), ended('failed')], true);
    now = daysAgo(-1);
    book.replace(date, [ended('failed')], [ended('passed')]);
    await book.read();
    expect(saved).toEqual({ '2026-12-23': day({ 'vet/swap/copied': 1, 'result/all/passed': 1 }, { 10: 1 }) });
  });
  it('loses nothing when much is counted at once', async () => {
    for (let i = 0; i < 40; i++) { book.add([vet()], true); if (i % 7 === 0) await Promise.resolve(); }
    await book.read();
    expect((saved as Stats)['2026-12-23']!.counts['vet/swap/copied']).toBe(40);
  });
  it('is never in the way when saving or reading fails, and does not wipe what is there', async () => {
    saved = { '2026-12-22': day({ 'vet/swap/copied': 5 }, { 9: 5 }) };
    const before = structuredClone(saved);
    save = async () => { throw new Error('full'); };
    expect(() => book.add([vet()], true)).not.toThrow();
    await vi.waitFor(() => expect(onError).toHaveBeenCalledTimes(1));
    save = async s => { saved = structuredClone(s); };
    load = async () => { throw new Error('no'); };
    book.add([vet()], true);
    await vi.waitFor(() => expect(onError).toHaveBeenCalledTimes(2));
    expect(saved).toEqual(before);
    load = async () => structuredClone(saved);
    book.add([vet()], true);
    await book.read();
    expect(Object.keys(saved as Stats)).toHaveLength(2);
  });
  it('deletes counts after 90 days', async () => {
    saved = Object.fromEntries([0, 89, 90, 200].map(n => [dateOf(daysAgo(n)), day({ 'vet/swap/copied': 1 }, { 9: 1 })]));
    await book.read();
    expect(Object.keys(saved as Stats)).toEqual([dateOf(daysAgo(0)), dateOf(daysAgo(89))]);
  });
  it('drops the oldest days when it is full, and never today', async () => {
    const big = Object.fromEntries(Array.from({ length: 4000 }, (_, i) => [`field/swap.${i}`.padEnd(90, 'x') + '/typed', 1]));
    const dates = [0, 1, 2, 3, 4].map(n => dateOf(daysAgo(n)));
    saved = Object.fromEntries(dates.map(d => [d, day(big, { 9: 1 })]));
    expect(bytesOf(saved as Stats)).toBeGreaterThan(MAX_BYTES);
    await book.read();
    expect(Object.keys(saved as Stats)).toEqual(dates.slice(0, 2));
    expect(bytesOf(saved as Stats)).toBeLessThanOrEqual(MAX_BYTES);
    saved = { [dates[0]!]: day({ ...big, ...Object.fromEntries(Object.keys(big).flatMap(k => ['b', 'c'].map(x => [x + k, 1]))) }), [dates[1]!]: day({ 'vet/swap/copied': 1 }) };
    await book.read();
    expect(Object.keys(saved as Stats)).toEqual([dates[0]]);
  });
  it('adds up what has a number, and takes it back', async () => {
    const clicks = (n: number) => ({ group: 'trace' as const, id: 'swap', action: 'clicks', n });
    const date = book.add([clicks(7), clicks(0)]);
    book.add([clicks(5)]);
    book.replace(date, [clicks(7)], []);
    await book.read();
    expect(saved).toEqual({ '2026-12-23': day({ 'trace/swap/clicks': 5 }) });
  });
  it('ignores damaged data', () => {
    for (const x of [null, 5, [], 'x', { a: 1 }, { '2026-12-23': 4 }]) expect(readStats(x, now)).toEqual({});
    expect(readStats({ '2026-12-23': { counts: { 'vet/swap/copied': 'x', 'vet/key/copied': -1 } } }, now)).toEqual({ '2026-12-23': day({}) });
  });
});

describe('summary', () => {
  const stats: Stats = {
    '2026-12-23': day({ 'vet/swap/copied': 3, 'note/sr/copied': 1, 'diy/rev/sent': 2, 'diy/rev/educated': 1, 'diy/puk/sent': 1, 'result/all/passed': 1, 'result/all/declined': 2, 'decline/aon/declined': 2, 'feature/copy/used': 3 }, { 6: 2, 10: 6 }),
    '2026-12-16': day({ 'vet/key/copied': 4 }, { 10: 1, 21: 3 })
  };
  it('adds up a period', () => {
    const s = summarize(stats, names, 7, now);
    expect(s.asked).toEqual([{ name: 'SIM Swap', count: 3 }, { name: '456 Reversal DIY', count: 3 }, { name: 'SR raised', count: 1 }, { name: 'Send PUK', count: 1 }]);
    expect([s.total, s.passed, s.failed, s.declined]).toEqual([8, 1, 0, 2]);
    expect(s.guides[0]).toEqual({ name: '456 Reversal', sent: 2, educated: 1 });
    expect(s.unused).toEqual(['Quick notes']);
    expect(s.busiest).toEqual({ hour: 10, weekday: undefined });
    expect([s.hours[0]!.hour, s.hours.at(-1)!.hour]).toEqual([6, 19]);
    expect(summarize(stats, names, 30, now).total).toBe(12);
  });
  it('says how swaps went, and what they saved', () => {
    const run = {
      'swapRun/started/none': 3, 'swapRun/started/answers': 1, 'swapRun/stopped/answers': 1, 'swapRun/failed/callerChecks': 1, 'swapRun/sent/form': 1,
      'swapRun/sentAuto/form': 1, 'swapRun/swapped/result': 2, 'swapRun/clicks/none': 3, 'swapRun/clicks/answers': 17
    };
    expect(summarize({ '2026-12-23': day(run) }, names, 1, now).swap).toEqual({ started: 4, swapped: 2, failed: 1, stopped: 1, left: 0, saved: 15 });
    expect(toCsv({ '2026-12-23': day(run) }, names, 1, now)).toContain('2026-12-23,Swap in 360,Stopped by you,Answers,1,,');
    expect(summarize({}, names, 1, now).swap.saved).toBe(0);
  });
  it('names a weekday only when one is busier', () => {
    const two = { '2026-12-21': day({}, { 9: 5 }), '2026-12-22': day({}, { 9: 1 }) };
    expect(summarize(two, names, 7, now).busiest).toEqual({ hour: 9, weekday: 1 });
    two['2026-12-22'].hours[9] = 5;
    expect(summarize(two, names, 7, now).busiest?.weekday).toBeUndefined();
  });
});

describe('CSV', () => {
  it('has one row per day and item, for the period only', () => {
    const stats = { '2026-12-23': day({ 'feature/copy/used': 2, 'vet/swap/copied': 31 }), '2026-12-22': day({ 'diy/rev/educated': 1 }), '2026-12-01': day({ 'vet/swap/copied': 9 }) };
    expect(toCsv(stats, names, 7, now).split('\r\n')).toEqual([
      'date,group,item,action,count,out_of,ui', '2026-12-23,Vet,SIM Swap,Copied,31,,', '2026-12-23,Feature,Copy note,Used,2,,', '2026-12-22,DIY,456 Reversal,Educated,1,,']);
  });
  it('escapes commas and quotes, and stops formulas', () => {
    const odd = { a: 'Swap, "new"', b: '=1+1', c: '+x', d: '-x', e: '@x' };
    const counts = Object.fromEntries(Object.keys(odd).map((id, i) => [`vet/${id}/copied`, 9 - i]));
    const lines = toCsv({ '2026-12-23': day(counts) }, { ...names, vet: odd }, 1, now).split('\r\n').slice(1);
    expect(lines.map(l => l.slice('2026-12-23,Vet,'.length, -',Copied,9,,'.length))).toEqual(['"Swap, ""new"""', "'=1+1", "'+x", "'-x", "'@x"]);
  });
});

describe('by type', () => {
  const traced = {
    'vet/swap/copied': 40, 'trace/swap/vets': 40, 'trace/swap/cleared': 8, 'trace/swap/clearedNewCall': 2, 'trace/swap/recopied': 4,
    'end/swap/passed': 30, 'end/swap/failed': 10, 'time/swap/2to4': 20, 'time/swap/under1': 10, 'next/swap/sms': 12, 'next/swap/none': 20,
    'field/swap.id/typed': 10, 'field/swap.id/from360': 25, 'field/swap.id/fromnote': 3, 'field/swap.id/changed': 5, 'field/swap.id/early': 2,
    'field/swap.id/failed': 6, 'field/swap.id/blocked': 7, 'field/own/typed': 60, 'effort/typed0/vets': 40, 'effort/typed0/recopied': 4,
    'field/swap.id/late': 3, 'field/swap.id/failed360': 4, 'field/swap.name/blank360': 5, 'before/swap/sms': 6, 'before/swap/other': 4,
    'trace/swap/clicks': 300, 'trace/swap/clickVets': 30, 'switch/swap/key': 3, 'ui/1/vets': 40
  };
  const row = (csv: string, start: string) => csv.split('\r\n').find(l => l.startsWith(`2026-12-23,${start}`))?.slice(`2026-12-23,${start}`.length);
  it('gives every count the number it is out of, so no share is above 100%', () => {
    const csv = toCsv({ '2026-12-23': day(traced) }, names, 1, now);
    expect(row(csv, 'Field,SIM Swap: ID Number,Typed')).toBe(',10,40,1');
    expect(row(csv, 'Field,SIM Swap: ID Number,Failed')).toBe(',6,40,1');
    expect(row(csv, 'Field,SIM Swap: ID Number,Changed before first copy')).toBe(',5,38,1');
    expect(row(csv, 'Field,SIM Swap: ID Number,Answered before a field above')).toBe(',2,10,1');
    expect(row(csv, 'Field,SIM Swap: ID Number,Answered after a field below')).toBe(',3,10,1');
    expect(row(csv, 'Field,SIM Swap: ID Number,Failed by 360')).toBe(',4,40,1');
    expect(row(csv, 'Field,SIM Swap: Full Names,"Blank, with a line open in 360"')).toBe(',5,40,1');
    expect(row(csv, 'Last thing before clearing without copying,SIM Swap,SMS')).toBe(',6,10,1');
    expect(row(csv, 'Vets by type,SIM Swap,"Clicks before the first copy, added up"')).toBe(',300,,1');
    expect(row(csv, 'Field,SIM Swap: ID Number,Paste refused')).toBe(',7,,1');
    expect(row(csv, 'Field,Your own field,Typed')).toBe(',60,,1');
    expect(row(csv, 'Vets by type,SIM Swap,Cleared without copying')).toBe(',8,50,1');
    expect(row(csv, 'Vets by type,SIM Swap,Copied again after a change')).toBe(',4,40,1');
    expect(row(csv, 'Time to first copy (includes talking),SIM Swap,2-4 min')).toBe(',20,30,1');
    expect(row(csv, 'First action after copy,SIM Swap,SMS')).toBe(',12,32,1');
    expect(row(csv, 'Type switched before copying,SIM Swap,To Start Key')).toBe(',3,,1');
    for (const line of csv.split('\r\n').slice(1)) {
      const [count, most] = line.split(',').slice(-3).map(Number);
      if (most) expect(count).toBeLessThanOrEqual(most);
    }
  });
  it('never credits a day with two versions of the screen to one of them', () => {
    const csv = toCsv({ '2026-12-23': day({ 'vet/swap/copied': 3, 'ui/1/vets': 1, 'ui/2/vets': 2 }), '2026-12-22': day({ 'vet/swap/copied': 3 }) }, names, 7, now);
    expect(csv).toContain('2026-12-23,Vet,SIM Swap,Copied,3,,mixed');
    expect(csv).toContain('2026-12-22,Vet,SIM Swap,Copied,3,,');
  });
  it('never saves or shows an action or a field it does not know', async () => {
    const odd = 'JANE 0712000000';
    book.add([{ group: 'field', id: 'swap.name', action: odd }, { group: 'field', id: `swap.${odd}`, action: 'typed' }, { group: 'switch', id: 'swap', action: odd }]);
    await book.read();
    expect(saved).toEqual({ '2026-12-23': day({ 'field/own/typed': 1, 'switch/swap/own': 1 }) });
    expect(toCsv({ '2026-12-23': day({ [`vet/swap/${odd}`]: 1, 'field/swap.name/constructor': 1 }) }, names, 1, now)).toBe('date,group,item,action,count,out_of,ui');
  });
  it('adds up the days of a type', () => {
    const [swap] = typesOf({ '2026-12-23': day(traced), '2026-12-22': day({ 'trace/swap/vets': 2, 'field/swap.name/from360': 2, 'field/swap.id/typed': 1 }) }, names, 7, now);
    expect(swap).toMatchObject({ name: 'SIM Swap', vets: 42, end: { passed: 30, failed: 10 } });
    expect(swap!.fields.map(f => [f.name, f.counts.typed])).toEqual([['Full Names', undefined], ['ID Number', 11]]);
    expect(swap!.before).toEqual({ sms: 6, other: 4 });
  });
  it('stays small after 90 busy days', () => {
    const counts = Object.fromEntries(Array.from({ length: 400 }, (_, i) => [`field/startkey.sk_mpesa_txn${i}/fromnote`, 55]));
    const size = JSON.stringify(Object.fromEntries(Array.from({ length: 90 }, (_, i) => [dateOf(daysAgo(i)), day(counts)]))).length;
    expect(size).toBeLessThan(2 * MAX_BYTES);
  });
});

describe('page', () => {
  let root: HTMLElement, view: StatsView;
  const files: [string, string][] = [], cleared = vi.fn();
  const press = (text: string) => [...root.querySelectorAll('button')].find(b => b.textContent === text)!.click();
  beforeEach(async () => {
    vi.useFakeTimers({ now, toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    files.length = 0; cleared.mockClear();
    root = document.createElement('div');
    view = new StatsView(root, { names, book, saveFile: (...f) => { files.push(f); }, onCleared: cleared });
    return () => { vi.useRealTimers(); };
  });
  it('says so when there is nothing yet', async () => {
    await view.open();
    expect(root.textContent).toBe('No stats yet.They start with the next note you copy.');
  });
  it('shows counts, says what a bar is, and exports the chosen period', async () => {
    book.add([vet(), ended('passed')], true);
    await view.open();
    expect(root.textContent).toContain('customer request in the last 7 days');
    const bar = root.querySelector('[data-say="10am: 1 request"]')!;
    bar.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    expect(root.querySelector('.st-say')!.textContent).toBe('10am: 1 request');
    bar.dispatchEvent(new MouseEvent('mouseout', { bubbles: true }));
    expect(root.querySelector('.st-say')!.textContent).toBe('Busiest at 10am');
    press('Today'); press('Export raw');
    expect(files).toEqual([['date,group,item,action,count,out_of,ui\r\n2026-12-23,Vet,SIM Swap,Copied,1,,\r\n2026-12-23,Vet result,All vets,Passed,1,,', 'my-stats-today.csv']]);
  });
  it('says that types are not measured yet, and then shows what is known about them', async () => {
    book.add([vet(), ended('passed')], true);
    await view.open();
    expect(root.textContent).toContain('Not measured yet.');
    book.add([{ group: 'trace', id: 'swap', action: 'vets' }, { group: 'time', id: 'swap', action: '2to4' }, { group: 'field', id: 'swap.name', action: 'from360' }]);
    await view.open();
    const type = root.querySelector('.st-type')!;
    expect(type.hasAttribute('open')).toBe(false);
    expect(type.textContent).toContain('mostly 2-4 min: 1 of 1, includes talking');
    expect(type.querySelector('.st-field')!.textContent).toBe('Full Namesfrom 360 1');
  });
  it('shows the space used, the clicks and how swaps went', async () => {
    book.add([vet(), ended('passed'), { group: 'trace', id: 'swap', action: 'vets' }, { group: 'trace', id: 'swap', action: 'clickVets' },
      { group: 'trace', id: 'swap', action: 'clicks', n: 7 }, { group: 'trace', id: 'swap', action: 'cleared' }, { group: 'before', id: 'swap', action: 'sms' }], true);
    await view.open();
    expect(root.textContent).not.toContain('Swap button');
    expect(root.textContent).toContain('about 7 in each vet');
    expect(root.textContent).toContain('most often an SMS: 1 of 1');
    expect(root.textContent).toContain(`${bytesOf(saved as Stats)} of 1,048,576 bytes used. When it is full, the oldest day goes first.`);
    for (const [id, n] of [['started', 1], ['clicks', 9], ['sent', 1], ['swapped', 1]] as const) book.add([{ group: 'swapRun', id, action: 'form', n }]);
    await view.open();
    expect(root.textContent).toContain('Swap buttonStarted 1 time: 1 swapped. It saved about 7 clicks.');
  });
  it('clears only on a second click within 4 seconds', async () => {
    book.add([vet()], true);
    await view.open();
    press('Clear my stats');
    vi.advanceTimersByTime(4000);
    press('Clear my stats');
    expect(cleared).not.toHaveBeenCalled();
    press('Click again to clear');
    await vi.waitFor(() => expect(root.textContent).toContain('No stats yet.'));
    expect(saved).toEqual({});
    expect(cleared).toHaveBeenCalledTimes(1);
  });
});
