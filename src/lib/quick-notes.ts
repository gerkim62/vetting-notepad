import type { QuickNotesConfig, QuickGuide } from '../types/index.js';
import { renderIcon } from './icons.js';
import { escapeHtml } from './utils.js';

export type Choice = 'sent' | 'educated' | '';
export type Choices = Record<string, Choice>;

export interface QuickNotesDeps {
  /** The text of an SMS template, with these details filled in. '' when there is no such template. */
  sms: (id: string, values: Record<string, string>) => string;
  /** False when the clipboard refused it. */
  copy: (text: string) => Promise<boolean>;
  /** The window shrinks into this when it closes. */
  shrinkTo: () => DOMRect;
  saveChoices: (choices: Choices) => void;
  onNoteCopied: (note: string) => void;
  /** Called again once the window has fully closed. */
  onOpen: (isOpen: boolean) => void;
  /** For My stats. A guide is counted once each time the window is open. */
  count: (group: 'note' | 'diy', id: string, action: 'copied' | 'sent' | 'educated') => void;
  /** A note was copied beside the button, without the window. */
  onBeside?: () => void;
  onCopyFailed: () => void;
}

const isChoice = (x: unknown): x is Choice => x === 'sent' || x === 'educated' || x === '';

/** The choices in the top row, as saved, or as they start. */
export function readChoices(config: QuickNotesConfig, saved: unknown): Choices {
  return Object.fromEntries(config.extras.map(({ id, start }) => {
    const was: unknown = typeof saved === 'object' && saved !== null ? Reflect.get(saved, id) : undefined;
    return [id, isChoice(was) ? was : isChoice(start) ? start : ''];
  }));
}

/** What the top row adds to a note: ". DIY sent, educated on Hakikisha". */
export function noteEnding(config: QuickNotesConfig, choices: Choices, without: string[] = []): string {
  const names = (choice: Choice) => config.extras.filter(x => choices[x.id] === choice && !without.includes(x.id)).map(x => x.name).join(' and ');
  const sent = names('sent');
  const educated = names('educated');
  if (sent && educated) return `. ${sent} sent, educated on ${educated}`;
  if (sent) return `. ${sent} sent`;
  return educated ? `. Educated on ${educated}` : '';
}

/** What a note is counted as. Notes with the same id differ in how long it takes. */
export const noteId = ({ notes }: QuickNotesConfig, note: QuickNotesConfig['notes'][number]): string =>
  (note.sla && notes.some(n => n !== note && n.id === note.id) ? `${note.id}_${note.sla}` : note.id);

const digits = (text: string): string => text.replace(/[\s-]/g, '');
const isMobile = (text: string): boolean => /^(\+?254|0)?[17]\d{8}$/.test(text);

const TICK_MS = 120;
const SHRINK_MS = 120;
const PREVIEW_AFTER_MS = 300;
/** Long enough to cross the gap between two buttons without the preview blinking. */
const PREVIEW_STAYS_MS = 80;
const BUBBLE_GAP = 9;
const BUBBLE_EDGE = 8;

/** The window behind the lightning button: ready notes and DIY guides, each one click away. */
export class QuickNotes {
  private choices: Choices;
  /** The buttons beside the lightning button. */
  private beside: HTMLElement[] = [];
  /** Everything in the window but the boxes for details. */
  private readonly list: HTMLElement;
  /** All guides in the order of their buttons. */
  private readonly guides: QuickGuide[];
  /** Guides whose SMS was copied since the window was opened. */
  private readonly smsCopied = new Set<QuickGuide>();
  /** The guide whose details are being typed. They are only ever in the two boxes. */
  private asking: QuickGuide | null = null;
  /** 'ticking' and 'shrinking' take no more clicks. */
  private state: 'closed' | 'open' | 'ticking' | 'shrinking' = 'closed';
  private closeTimer: ReturnType<typeof setTimeout> | undefined;
  /** The window opened under a pointer that has not moved since, which is not a question about what is under it. */
  private isResting = false;
  private previewTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly preview: HTMLElement;
  /** In the strip that the window leaves free, in line with the lightning button. It is part of the overlay, which closes on any click. */
  private readonly x: HTMLButtonElement;
  private readonly form: HTMLFormElement;
  private readonly number: HTMLInputElement;
  private readonly code: HTMLInputElement;
  private readonly go: HTMLButtonElement;
  private readonly problem: HTMLElement;

  constructor(
    private readonly root: HTMLElement,
    private readonly overlay: HTMLElement,
    private readonly config: QuickNotesConfig,
    private readonly deps: QuickNotesDeps
  ) {
    this.choices = readChoices(config, null);
    this.guides = config.groups.flatMap(g => g.guides);
    const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string): HTMLElementTagNameMap[K] =>
      Object.assign(document.createElement(tag), { className });

    this.form = make('form', 'qn-ask');
    this.form.hidden = true;
    this.form.noValidate = true;
    const field = (label: string) => {
      const box = make('div', 'qn-field');
      const input = Object.assign(make('input', ''), { placeholder: label, ariaLabel: label, autocomplete: 'off', inputMode: 'numeric' });
      const paste = Object.assign(make('button', ''), { type: 'button', tabIndex: -1, title: 'Paste', ariaLabel: `Paste ${label}` });
      paste.innerHTML = renderIcon('ClipboardPaste', { size: 15 });
      paste.addEventListener('click', () => void this.pasteInto(input));
      input.addEventListener('input', () => this.check());
      box.append(input, paste);
      this.form.append(box);
      return input;
    };
    this.number = field('Number');
    this.code = field('PUK');
    this.go = Object.assign(make('button', 'qn-go'), { type: 'submit', textContent: 'Copy' });
    this.problem = make('small', '');
    this.problem.setAttribute('role', 'status');
    this.form.append(this.go, this.problem);
    this.form.addEventListener('submit', e => { e.preventDefault(); void this.sendAsked(); });

    const list = this.list = make('div', 'qn-list');
    list.innerHTML = `
      <div class="qn-extras">${config.extras.map(x => `<div role="group" aria-label="${escapeHtml(x.name)}"><b>${escapeHtml(x.name)}</b>${
        [['sent', 'Sent'], ['educated', 'Educated']].map(([value, text]) =>
          `<button type="button" data-extra="${escapeHtml(x.id)}" data-choice="${value}">${text}</button>`).join('')}</div>`).join('')}</div>
      <div class="qn-notes">${config.notes.map((n, i) =>
        `<button type="button" data-note="${i}">${escapeHtml(n.label ?? n.text)}${n.sla ? `<span>${escapeHtml(n.sla)}</span>` : ''}</button>`).join('')}</div>
      ${config.groups.map(({ title, guides }) => `<h3>${escapeHtml(title)}</h3><div class="qn-guides">${guides.map(g => {
        const i = this.guides.indexOf(g);
        const name = escapeHtml(g.title);
        return `<div><button type="button" class="qn-sms" data-sms="${i}" aria-label="Copy ${name} SMS">${name}<span></span></button>` +
          `<button type="button" class="qn-note" data-guide="${i}" aria-label="Copy ${name} note"><span>Note</span></button></div>`;
      }).join('')}</div>`).join('')}`;
    root.tabIndex = -1;
    root.replaceChildren(this.form, list);
    this.preview = make('div', 'qn-preview');
    this.preview.hidden = true;
    this.preview.ariaHidden = 'true';
    root.after(this.preview);
    this.x = Object.assign(make('button', 'qn-x'), { type: 'button', ariaLabel: 'Close' });
    this.x.innerHTML = renderIcon('X', { size: 16 });
    overlay.replaceChildren(this.x);
    root.addEventListener('click', e => this.onClick(e));
    root.addEventListener('mouseover', e => { if (!this.isResting) this.onHover(e); });
    root.addEventListener('mousemove', e => {
      if (!this.isResting || (e.movementX === 0 && e.movementY === 0)) return;
      this.isResting = false;
      this.onHover(e);
    });
    root.addEventListener('mouseleave', () => this.hidePreview());
    overlay.addEventListener('click', () => this.close());
    // Before every other listener: Esc closes this window only, and Ctrl+Enter must not copy the vetting note behind it.
    window.addEventListener('keydown', e => this.onKey(e), true);
  }

  get isOpen(): boolean { return this.state === 'open' || this.state === 'ticking'; }

  setChoices(saved: unknown): void {
    this.choices = readChoices(this.config, saved);
    this.tellBeside();
  }

  /** Puts the notes that are copied most in a row beside the button. */
  showBeside(box: HTMLElement): void {
    const list = this.config.notes.map((n, i) => ({ n, i })).filter(({ n }) => n.id === this.config.beside);
    box.hidden = list.length === 0;
    box.innerHTML = `<span>${escapeHtml(list[0]?.n.name ?? '')}</span>${list.map(({ n, i }) =>
      `<button type="button" data-note="${i}" aria-label="Copy ${escapeHtml([n.text, n.sla].filter(Boolean).join(', '))}">${escapeHtml(n.sla ?? 'Copy')}</button>`).join('')}`;
    this.beside = [...box.querySelectorAll('button')];
    this.tellBeside();
    for (const button of this.beside) button.addEventListener('click', () => void this.copyBeside(button));
  }

  /** The tip is the note itself, with what the choices at the top add to it. */
  private tellBeside(): void { for (const button of this.beside) button.dataset.tip = this.textOf(button); }

  private async copyBeside(button: HTMLElement): Promise<void> {
    const note = this.textOf(button);
    if (!await this.deps.copy(note)) return this.deps.onCopyFailed();
    this.deps.onBeside?.();
    this.countNote(button);
    this.deps.onNoteCopied(note);
  }

  /** The notes are at the end of the window where the button is, so they are close to the pointer. */
  private placeNotes(): void {
    const middle = (r: DOMRect): number => r.top + r.height / 2;
    const button = this.deps.shrinkTo(), area = this.overlay.getBoundingClientRect();
    const isLow = middle(button) > middle(area);
    for (const el of [this.root, this.overlay]) el.classList.toggle('at-top', !isLow);
    this.x.style.setProperty('--at', `${button.left + button.width / 2 - area.left}px`);
    const parts = [...this.list.querySelectorAll('.qn-extras, .qn-notes')];
    if (isLow) this.list.append(...parts);
    else this.list.prepend(...parts);
    this.list.classList.toggle('notes-last', isLow);
    this.root.scrollTop = isLow ? this.root.scrollHeight : 0;
  }

  open(): void {
    clearTimeout(this.closeTimer);
    this.reset();
    this.state = 'open';
    this.isResting = true;
    this.root.hidden = this.overlay.hidden = false;
    this.placeNotes();
    this.deps.onOpen(true);
    this.showChoices();
    this.root.focus({ preventScroll: true });
  }

  /** Shrinks into the button. What was typed is gone at once. */
  close(): void {
    if (!this.isOpen) return;
    clearTimeout(this.closeTimer);
    this.hidePreview();
    this.number.value = this.code.value = '';
    this.state = 'shrinking';
    const from = this.root.getBoundingClientRect();
    const to = this.deps.shrinkTo();
    this.root.style.transformOrigin = `${to.left + to.width / 2 - from.left}px ${to.top + to.height / 2 - from.top}px`;
    this.root.classList.add('closing');
    this.overlay.classList.add('closing');
    this.closeTimer = setTimeout(() => {
      this.state = 'closed';
      this.root.hidden = this.overlay.hidden = true;
      this.reset();
      this.deps.onOpen(false);
    }, SHRINK_MS);
  }

  private reset(): void {
    this.hidePreview();
    this.root.classList.remove('closing');
    this.overlay.classList.remove('closing');
    this.root.querySelector('.copied')?.classList.remove('copied');
    this.ask(null);
    this.smsCopied.clear();
    this.showGuides();
  }

  /** Ticks what was sent, and points to the note about it. */
  private showGuides(): void {
    for (const b of this.root.querySelectorAll<HTMLElement>('.qn-sms')) {
      const guide = this.guides[Number(b.dataset.sms)];
      const isSent = guide !== undefined && this.smsCopied.has(guide);
      b.parentElement?.classList.toggle('sent', isSent);
      const label = b.querySelector('span');
      if (label) label.innerHTML = isSent ? renderIcon('Check', { size: 14, strokeWidth: 2.6 }) : 'SMS';
    }
  }

  private showChoices(): void {
    for (const b of this.root.querySelectorAll<HTMLElement>('[data-extra]')) {
      b.setAttribute('aria-pressed', String(this.choices[b.dataset.extra ?? ''] === b.dataset.choice));
    }
  }

  private onKey(e: KeyboardEvent): void {
    if (this.state === 'closed') return;
    if (e.key === 'Escape') {
      this.close();
      e.preventDefault();
      e.stopImmediatePropagation();
    } else if ((e.altKey && e.shiftKey && /^Key/.test(e.code)) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) {
      // The shortcut opens another screen, or the vetting types.
      this.close();
    } else if (e.ctrlKey && e.key === 'Enter') {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (this.asking) this.form.requestSubmit();
    }
  }

  /** The note or the SMS a button copies. '' for any other button. */
  private textOf(button: HTMLElement | null | undefined): string {
    const { note, guide, sms } = button?.dataset ?? {};
    const picked = this.config.notes[Number(note)];
    if (picked) return [picked.text, picked.sla && `${picked.sla} SLA`].filter(Boolean).join(', ') + noteEnding(this.config, this.choices, picked.without);
    const named = this.guides[Number(guide)];
    if (named) return this.smsCopied.has(named) ? named.sent : named.educated;
    const wanted = this.guides[Number(sms)];
    if (!wanted) return '';
    return this.deps.sms(wanted.sms, wanted.ask ? { [wanted.ask.number]: '(number)', [wanted.ask.code]: '(PUK)' } : {});
  }

  private onHover(e: MouseEvent): void {
    const button = e.target instanceof Element ? e.target.closest<HTMLElement>('button') : null;
    const text = this.state === 'open' && !this.asking ? this.textOf(button) : '';
    clearTimeout(this.previewTimer);
    if (!text || !button) {
      this.previewTimer = setTimeout(() => this.hidePreview(), PREVIEW_STAYS_MS);
    } else if (this.preview.hidden) {
      this.previewTimer = setTimeout(() => this.showPreview(text, button), PREVIEW_AFTER_MS);
    } else {
      this.showPreview(text, button);
    }
  }

  /** A speech bubble over the button, or under it when there is no room. */
  private showPreview(text: string, button: HTMLElement): void {
    const { preview, overlay } = this;
    preview.textContent = text;
    preview.classList.toggle('sms', button.dataset.sms !== undefined);
    preview.hidden = false;
    const area = overlay.getBoundingClientRect();
    const at = button.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = preview;
    const middle = at.left + at.width / 2 - area.left;
    const left = Math.max(BUBBLE_EDGE, Math.min(area.width - width - BUBBLE_EDGE, middle - width / 2));
    const above = at.top - area.top - height - BUBBLE_GAP;
    const under = above < 4;
    preview.classList.toggle('under', under);
    preview.style.left = `${left}px`;
    preview.style.top = `${under ? at.bottom - area.top + BUBBLE_GAP : above}px`;
    // Where the tail is, clear of the round corners.
    preview.style.setProperty('--tail', `${Math.max(20, Math.min(width - 20, middle - left))}px`);
  }

  private hidePreview(): void {
    clearTimeout(this.previewTimer);
    this.preview.hidden = true;
  }

  private onClick(e: MouseEvent): void {
    if (this.state !== 'open') return;
    const button = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-extra], [data-note], [data-guide], [data-sms]') : null;
    if (!button) return;
    const { extra, choice, note, guide, sms } = button.dataset;
    if (extra !== undefined) {
      this.choices[extra] = this.choices[extra] === choice || !isChoice(choice) ? '' : choice;
      this.showChoices();
      this.tellBeside();
      this.deps.saveChoices(this.choices);
    } else if (note !== undefined || guide !== undefined) {
      void this.copyNote(button);
    } else {
      const wanted = this.guides[Number(sms)];
      if (wanted?.ask) this.ask(this.asking ? null : wanted);
      else if (wanted) void this.copySms(wanted, {});
    }
  }

  /** Copies at the click, ticks the button, then closes. */
  private async copyNote(button: HTMLElement): Promise<void> {
    this.state = 'ticking';
    this.hidePreview();
    const note = this.textOf(button);
    const ok = await this.deps.copy(note);
    if (ok) {
      this.countNote(button);
      this.deps.onNoteCopied(note);
    } else {
      this.deps.onCopyFailed();
    }
    // Closed with Esc while it was copying.
    if (this.state !== 'ticking') return;
    if (!ok) return this.close();
    button.classList.add('copied');
    this.closeTimer = setTimeout(() => this.close(), TICK_MS);
  }

  private countNote({ dataset }: HTMLElement): void {
    const note = this.config.notes[Number(dataset.note)];
    const guide = this.guides[Number(dataset.guide)];
    if (note) this.deps.count('note', noteId(this.config, note), 'copied');
    else if (guide && !this.smsCopied.has(guide)) this.deps.count('diy', guide.sms, guide.ask ? 'sent' : 'educated');
  }

  private async copySms(guide: QuickGuide, values: Record<string, string>): Promise<void> {
    const text = this.deps.sms(guide.sms, values);
    const ok = text !== '' && await this.deps.copy(text);
    if (!ok) {
      this.close();
      this.deps.onCopyFailed();
      return;
    }
    if (!this.smsCopied.has(guide)) this.deps.count('diy', guide.sms, 'sent');
    if (!this.isOpen) return;
    this.smsCopied.add(guide);
    this.showGuides();
  }

  private ask(guide: QuickGuide | null): void {
    this.asking = guide;
    this.hidePreview();
    this.form.hidden = !guide;
    this.number.value = this.code.value = '';
    this.check();
    if (guide) this.number.focus();
  }

  private isCode(text: string): boolean { return /^\d+$/.test(text) && text.length === this.asking?.ask?.codeLength; }

  private check(): void {
    this.go.disabled = !(isMobile(digits(this.number.value)) && this.isCode(digits(this.code.value)));
    this.problem.textContent = '';
  }

  private async sendAsked(): Promise<void> {
    const guide = this.asking;
    if (!guide?.ask || this.go.disabled) return;
    const values = { [guide.ask.number]: digits(this.number.value), [guide.ask.code]: digits(this.code.value) };
    this.ask(null);
    await this.copySms(guide, values);
  }

  private async pasteInto(input: HTMLInputElement): Promise<void> {
    const guide = this.asking;
    input.focus();
    let text: string;
    try {
      text = digits(await navigator.clipboard.readText());
    } catch {
      this.problem.textContent = 'Press Ctrl+V to paste';
      return;
    }
    // Closed, or another one opened, while the clipboard was read.
    if (!guide || this.asking !== guide) return;
    const isNumber = input === this.number;
    if (!(isNumber ? isMobile(text) : this.isCode(text))) {
      this.problem.textContent = isNumber ? 'Not a phone number' : `Not a PUK (${guide.ask?.codeLength} digits)`;
      return;
    }
    input.value = text;
    this.check();
    (isNumber || this.number.value ? this.code : this.number).focus();
  }
}
