import { summarize, toCsv, type Ranked, type StatNames, type Stats, type StatsBook, type Summary } from './stats.js';
import { escapeHtml } from './utils.js';

const PERIODS = [
  { days: 1, label: 'Today', when: 'today', file: 'today' },
  { days: 7, label: '7 days', when: 'in the last 7 days', file: '7-days' },
  { days: 30, label: '30 days', when: 'in the last 30 days', file: '30-days' }
];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const SHORT_LIST = 6;
const CLEAR_MS = 4000;

const number = (n: number): string => n.toLocaleString('en');
const hourName = (h: number): string => `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`;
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

  private draw(): void {
    clearTimeout(this.clearTimer);
    const { days, when } = this.chosen;
    if (!Object.values(this.stats).some(day => Object.keys(day.hours).length)) {
      this.root.innerHTML = '<p class="st-none">No stats yet.<br>They start with the next note you copy.</p>';
      return;
    }
    const s = summarize(this.stats, this.deps.names, days, new Date());
    const vets = s.passed + s.failed + s.declined;
    this.root.innerHTML = `
      <div class="st-period" role="group" aria-label="Period">${PERIODS.map((p, i) =>
        `<button type="button" data-period="${i}" aria-pressed="${i === this.period}">${p.label}</button>`).join('')}</div>
      <div class="st-total"><b>${number(s.total)}</b><span>customer ${s.total === 1 ? 'request' : 'requests'} ${when}</span></div>
      ${s.asked.length ? `<section><h3>What customers ask</h3>${this.bars(s.asked, 'asked')}</section>` : ''}
      ${vets ? `<section><h3>How vets end</h3><div class="st-ends">${[['Passed', s.passed], ['Failed', s.failed], ['Declined', s.declined]].map(([name, n]) =>
        `<div><b>${number(Number(n))}</b><span>${name}</span></div>`).join('')}</div>${s.reasons.length ? `<h4>Why declined</h4>${this.bars(s.reasons)}` : ''}</section>` : ''}
      ${s.guides.length ? `<section><h3>DIY guides</h3><table><tr><th>Guide</th><th>Sent</th><th>Educated</th></tr>${s.guides.map(g =>
        `<tr><td>${escapeHtml(g.name)}</td><td>${number(g.sent)}</td><td>${number(g.educated)}</td></tr>`).join('')}</table></section>` : ''}
      <section><h3>Features you use</h3>${s.used.length ? this.bars(s.used, 'used') : ''}
        ${s.unused.length ? `<h4>Not used ${when}</h4><p>${escapeHtml(s.unused.join(', '))}</p>` : ''}</section>
      ${s.busiest ? this.hours(s) : ''}
      <footer>Only counts are saved, on this computer. No names, numbers or anything you type.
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
