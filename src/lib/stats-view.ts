import { MAX_BYTES, bytesOf, summarize, toCsv, typesOf, type FieldStats, type Ranked, type StatNames, type Stats, type StatsBook, type Summary, type TypeStats } from './stats.js';
import { escapeHtml } from './utils.js';

const PERIODS = [
  { days: 1, label: 'Today', when: 'today', file: 'today' },
  { days: 7, label: '7 days', when: 'in the last 7 days', file: '7-days' },
  { days: 30, label: '30 days', when: 'in the last 30 days', file: '30-days' },
  { days: 90, label: '90 days', when: 'in the last 90 days', file: '90-days' }
];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const SHORT_LIST = 6;
const CLEAR_MS = 4000;

const number = (n: number): string => n.toLocaleString('en');
const hourName = (h: number): string => `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`;
/** A share says little about a few vets. */
const ENOUGH = 30;
const share = (n = 0, of = 0): string => `${number(n)} of ${number(of)}${of >= ENOUGH ? ` (${Math.round(n / of * 100)}%)` : ''}`;
const add = (counts: Record<string, number>, ...actions: string[]): number => (actions.length ? actions : Object.keys(counts)).reduce((n, a) => n + (counts[a] ?? 0), 0);
const top = (counts: Record<string, number>): string | undefined => Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0];
const TIMES: Record<string, string> = { under1: 'under 1 min', '1to2': '1-2 min', '2to4': '2-4 min', '4to10': '4-10 min', over10: 'over 10 min, may be left open' };
const NEXT: Record<string, string> = { sms: 'an SMS', note: 'a quick note', switch: 'another type', edit: 'an edit', clear: 'Clear', other: 'something else' };
const FIELD: [string, string][] = [
  ['from360', 'from 360'], ['pasted', 'pasted'], ['typed', 'typed'], ['said', 'customer said'], ['used360', 'offered by 360'], ['fromnote', 'from a note'], ['carried', 'from another type'],
  ['changed', 'changed'], ['failed', 'failed'], ['early', 'answered early'], ['late', 'answered late'],
  ['failed360', 'failed by 360'], ['same360', 'same as in 360'], ['other360', 'not the one in 360'], ['blank', 'blank'], ['blank360', 'blank with a line in 360'], ['blocked', 'paste refused']
];
const BEFORE: Record<string, string> = { sms: 'an SMS', note: 'a quick note', swapRun: 'Swap', decline: 'Decline', other: 'only answers' };
const requests = (n: number): string => `${number(n)} ${n === 1 ? 'request' : 'requests'}`;

export interface StatsViewDeps {
  names: StatNames;
  book: StatsBook;
  saveFile: (text: string, filename: string) => void;
  onCleared: () => void;
}

export class StatsView {
  private stats: Stats = {};
  private period = 1;
  private readonly expanded = new Set<string>();
  private clearTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly root: HTMLElement, private readonly deps: StatsViewDeps) {
    root.addEventListener('click', e => this.onClick(e));
    for (const type of ['mouseover', 'mouseout', 'focusin', 'focusout']) root.addEventListener(type, e => this.onBar(e));
  }

  async open(): Promise<void> {
    this.expanded.clear();
    try {
      this.stats = await this.deps.book.read();
      this.draw();
    } catch {
      clearTimeout(this.clearTimer);
      this.root.innerHTML = '<p class="st-none">Could not read your stats. Close this page and try again.</p>';
    }
  }

  private get chosen() { return PERIODS[this.period] ?? { days: 7, label: '', when: '', file: '' }; }

  private bars(list: Ranked[], more = ''): string {
    const most = Math.max(...list.map(x => x.count));
    const shown = more && !this.expanded.has(more) ? list.slice(0, SHORT_LIST) : list;
    return shown.map(({ name, count }) => `<div class="st-row"><span title="${escapeHtml(name)}">${escapeHtml(name)}</span>` +
      `<i style="width:${count / most * 100}%"></i><b>${number(count)}</b></div>`).join('') +
      (more && list.length > SHORT_LIST ? `<button type="button" class="st-more" data-more="${more}">${this.expanded.has(more) ? 'Show less' : `Show all ${list.length}`}</button>` : '');
  }

  private busiest({ busiest }: Summary): string {
    if (!busiest) return '';
    const day = busiest.weekday === undefined ? '' : WEEKDAYS[busiest.weekday];
    return `Busiest at ${hourName(busiest.hour)}${day ? `, mostly on ${day}${this.chosen.days > 7 ? 's' : ''}` : ''}`;
  }

  private hours(s: Summary): string {
    const most = Math.max(...s.hours.map(h => h.count));
    const marks = [0, 1, 2, 3, 4].map(i => s.hours[Math.round(i * (s.hours.length - 1) / 4)]?.hour ?? 0);
    return `<section><h3>When it's busy</h3><p class="st-say">${this.busiest(s)}</p>
      <div class="st-hours" style="grid-template-columns:repeat(${s.hours.length},1fr)">${s.hours.map(h => {
        const text = `${hourName(h.hour)}: ${requests(h.count)}`;
        return `<button type="button" data-say="${text}" aria-label="${text}"><i style="height:${h.count / most * 100}%"></i></button>`;
      }).join('')}</div><div class="st-axis">${marks.map(h => `<span>${hourName(h)}</span>`).join('')}</div></section>`;
  }

  private field({ name, counts }: FieldStats): string {
    const parts = FIELD.filter(([action]) => counts[action]).map(([action, text]) => `${text} ${number(counts[action] ?? 0)}`);
    return `<div class="st-field"><b>${escapeHtml(name)}</b><span>${parts.join(', ')}</span></div>`;
  }

  /** What is known about one type. It opens on a click, so the page stays short. */
  private type(t: TypeStats): string {
    const { end, time, trace, next, before } = t;
    const timed = add(time);
    const cleared = add(trace, 'cleared', 'clearedNewCall');
    const { none: _none, ...acted } = next;
    const after = top(acted);
    const band = top(time);
    const last = top(before);
    const lines: [string, string][] = [
      ['Results', [['passed', 'passed'], ['failed', 'failed'], ['declined', 'declined'], ['unfinished', 'unfinished']]
        .filter(([a = '']) => end[a]).map(([a = '', text]) => `${number(end[a] ?? 0)} ${text}`).join(', ')],
      ['Time to copy', band ? `mostly ${TIMES[band]}: ${share(time[band], timed)}, includes talking` : ''],
      ['Clicks to copy', trace.clicks && trace.clickVets ? `about ${number(Math.round(trace.clicks / trace.clickVets))} in each vet` : ''],
      ['After a copy', after ? `most often ${NEXT[after]}: ${share(next[after], add(next))}` : ''],
      ['Copied again', trace.recopied ? `${share(trace.recopied, t.vets)}, after a change` : ''],
      ['Not copied', cleared ? `${share(cleared, t.vets + cleared)} cleared` : ''],
      ['Before that', last ? `most often ${BEFORE[last]}: ${share(before[last], add(before))}` : '']
    ];
    return `<details class="st-type"><summary><span>${escapeHtml(t.name)}</span><b>${number(t.vets)}</b></summary>
      <dl>${lines.filter(([, text]) => text).map(([name, text]) => `<dt>${name}</dt><dd>${text}</dd>`).join('')}</dl>
      ${t.fields.length ? `<h4>Fields, in ${number(t.vets)} ${t.vets === 1 ? 'vet' : 'vets'}</h4>${t.fields.map(f => this.field(f)).join('')}` : ''}</details>`;
  }

  /** How the Swap button did. */
  private swaps({ swap }: Summary): string {
    if (!swap.started) return '';
    const ends = [[swap.swapped, 'swapped'], [swap.failed, 'did not pass a check'], [swap.stopped, 'stopped by you'], [swap.left, 'could not go on']]
      .filter(([n]) => n).map(([n, text]) => `${number(Number(n))} ${text}`).join(', ');
    return `<section><h3>Swap button</h3><p>Started ${number(swap.started)} ${swap.started === 1 ? 'time' : 'times'}${ends ? `: ${ends}` : ''}.${
      swap.saved ? ` It saved about ${number(swap.saved)} ${swap.saved === 1 ? 'click' : 'clicks'}.` : ''}</p></section>`;
  }

  /** How full it is. A sliver shows as soon as there is anything. */
  private space(): string {
    const bytes = bytesOf(this.stats);
    return `<div class="st-space"><i style="width:${Math.min(100, Math.max(0.5, bytes / MAX_BYTES * 100))}%"></i></div>
        <p>${number(bytes)} of ${number(MAX_BYTES)} bytes used. When it is full, the oldest day goes first.</p>`;
  }

  private draw(): void {
    clearTimeout(this.clearTimer);
    const { days, when } = this.chosen;
    if (!Object.values(this.stats).some(day => Object.keys(day.hours).length)) {
      this.root.innerHTML = '<p class="st-none">No stats yet.<br>They start with the next note you copy.</p>';
      return;
    }
    const s = summarize(this.stats, this.deps.names, days, new Date());
    const types = typesOf(this.stats, this.deps.names, days, new Date());
    const vets = s.passed + s.failed + s.declined;
    this.root.innerHTML = `
      <div class="st-period" role="group" aria-label="Period">${PERIODS.map((p, i) =>
        `<button type="button" data-period="${i}" aria-pressed="${i === this.period}">${p.label}</button>`).join('')}</div>
      <div class="st-total"><b>${number(s.total)}</b><span>customer ${s.total === 1 ? 'request' : 'requests'} ${when}</span></div>
      ${s.asked.length ? `<section><h3>What customers ask</h3>${this.bars(s.asked, 'asked')}</section>` : ''}
      ${vets ? `<section><h3>How vets end</h3><div class="st-ends">${[['Passed', s.passed], ['Failed', s.failed], ['Declined', s.declined]].map(([name, n]) =>
        `<div><b>${number(Number(n))}</b><span>${name}</span></div>`).join('')}</div>${s.reasons.length ? `<h4>Why declined</h4>${this.bars(s.reasons)}` : ''}</section>` : ''}
      ${vets ? `<section><h3>By type</h3>${types.length ? types.map(t => this.type(t)).join('') : '<p>Not measured yet. It starts with your next vet.</p>'}</section>` : ''}
      ${this.swaps(s)}
      ${s.guides.length ? `<section><h3>DIY guides</h3><table><tr><th>Guide</th><th>Sent</th><th>Educated</th></tr>${s.guides.map(g =>
        `<tr><td>${escapeHtml(g.name)}</td><td>${number(g.sent)}</td><td>${number(g.educated)}</td></tr>`).join('')}</table></section>` : ''}
      <section><h3>Features you use</h3>${s.used.length ? this.bars(s.used, 'used') : ''}
        ${s.unused.length ? `<h4>Not used ${when}</h4><p>${escapeHtml(s.unused.join(', '))}</p>` : ''}</section>
      ${s.busiest ? this.hours(s) : ''}
      <footer>Only totals are saved, on this computer, for 90 days: requests per hour, and per day what you use, how forms are filled, how swaps and vets end and rough time ranges. No names, numbers, anything you type, or list of calls. An exported file is yours to delete.
        ${this.space()}
        <div class="st-actions"><button type="button" data-export>Export raw</button><button type="button" data-clear>Clear my stats</button></div></footer>`;
  }

  /** The line above the bars says what the pointer or the focus is on. */
  private onBar(e: Event): void {
    const bar = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-say]') : null;
    const line = this.root.querySelector('.st-say');
    if (!bar || !line) return;
    const on = e.type === 'mouseover' || e.type === 'focusin';
    line.textContent = on ? bar.dataset.say ?? '' : this.busiest(summarize(this.stats, this.deps.names, this.chosen.days, new Date()));
  }

  private onClick(e: MouseEvent): void {
    const button = e.target instanceof Element ? e.target.closest('button') : null;
    if (!button) return;
    const { period, more, export: isExport, clear } = button.dataset;
    if (period !== undefined) {
      this.period = Number(period);
      this.redraw(`[data-period="${period}"]`);
    } else if (more !== undefined) {
      if (!this.expanded.delete(more)) this.expanded.add(more);
      this.redraw(`[data-more="${more}"]`);
    } else if (isExport !== undefined) {
      this.deps.saveFile(toCsv(this.stats, this.deps.names, this.chosen.days, new Date()), `my-stats-${this.chosen.file}.csv`);
    } else if (clear !== undefined) {
      this.clear(button);
    }
  }

  /** Drawing replaces the button that was pressed, so the focus goes to the new one. */
  private redraw(focus: string): void {
    this.draw();
    this.root.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true });
  }

  private clear(button: HTMLElement): void {
    if (!button.classList.contains('sure')) {
      button.classList.add('sure');
      button.textContent = 'Click again to clear';
      this.clearTimer = setTimeout(() => {
        button.classList.remove('sure');
        button.textContent = 'Clear my stats';
      }, CLEAR_MS);
      return;
    }
    clearTimeout(this.clearTimer);
    this.deps.book.clear().then(stats => {
      this.stats = stats;
      this.deps.onCleared();
      this.draw();
    }, () => {
      button.classList.remove('sure');
      button.textContent = 'Could not clear';
    });
  }
}
