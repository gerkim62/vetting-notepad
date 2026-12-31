/** Callpad: a floating scratchpad. */

import { renderIcon } from './icons.js';

export interface CallPadOptions {
  container: HTMLElement;
  /** The text of every pad, and which one is open. */
  initialPads?: string[];
  initialOpen?: number;
  initialWrap?: boolean;
  onSave?: (pads: string[], open: number) => void;
  onClose?: () => void;
  onSaveWrap?: (wrap: boolean) => void;
  onCopy?: (text: string) => Promise<boolean>;
}

/**
 * Joins non-empty lines with newline for Copy All.
 */
export function formatCallPadCopyAll(lines?: unknown[]): string {
  if (!Array.isArray(lines)) return '';
  return lines
    .filter((l): l is string => typeof l === 'string' && l.trim().length > 0)
    .join('\n');
}

/**
 * Migrates old callpad storage keys to vpad.callpad_lines.
 * Old keys: vpad.callpad_text, vpad.callpad_freetext, vpad.callpad_keys.
 * Never returns empty array (defaults to ['']).
 */
export function migrateCallpadStorage(storage: Record<string, unknown>): {
  lines: string[];
  keysToRemove: string[];
} {
  const keysToRemove: string[] = [];

  const existingLines = storage['vpad.callpad_lines'];
  if (Array.isArray(existingLines) && existingLines.length > 0) {
    if ('vpad.callpad_text' in storage) keysToRemove.push('vpad.callpad_text');
    if ('vpad.callpad_freetext' in storage) keysToRemove.push('vpad.callpad_freetext');
    if ('vpad.callpad_keys' in storage) keysToRemove.push('vpad.callpad_keys');
    return {
      lines: serializeCallPad(existingLines),
      keysToRemove
    };
  }

  const padText = storage['vpad.callpad_text'];
  if (typeof padText === 'string') {
    keysToRemove.push('vpad.callpad_text');
    if ('vpad.callpad_freetext' in storage) keysToRemove.push('vpad.callpad_freetext');
    if ('vpad.callpad_keys' in storage) keysToRemove.push('vpad.callpad_keys');
    const split = padText.split(/\r?\n/);
    return {
      lines: split.length > 0 ? split : [''],
      keysToRemove
    };
  }

  const freeText = storage['vpad.callpad_freetext'];
  if (typeof freeText === 'string') {
    keysToRemove.push('vpad.callpad_freetext');
    if ('vpad.callpad_keys' in storage) keysToRemove.push('vpad.callpad_keys');
    const split = freeText.split(/\r?\n/);
    return {
      lines: split.length > 0 ? split : [''],
      keysToRemove
    };
  }

  const padKeys = storage['vpad.callpad_keys'];
  if (Array.isArray(padKeys) && padKeys.length > 0) {
    keysToRemove.push('vpad.callpad_keys');
    const legacyLines = padKeys
      .map((k: unknown) => (typeof k === 'object' && k !== null && 'key' in k && typeof k.key === 'string' ? k.key : ''))
      .filter((k: string) => k && k.trim());
    return {
      lines: legacyLines.length > 0 ? legacyLines : [''],
      keysToRemove
    };
  }

  return {
    lines: [''],
    keysToRemove
  };
}

/**
 * Validates lines array: ensures at least one line, all strings.
 */
export function serializeCallPad(lines?: unknown[]): string[] {
  if (!Array.isArray(lines) || lines.length === 0) return [''];
  const res: string[] = [];
  for (const l of lines) {
    if (typeof l === 'string') res.push(l);
  }
  return res.length > 0 ? res : [''];
}

/** Reads the saved pads. Without any, `fallback` is the only one. */
export function readPads(saved: unknown, fallback: string[]): { pads: string[]; open: number } {
  const has = typeof saved === 'object' && saved !== null;
  const list: unknown = has ? Reflect.get(saved, 'pads') : null;
  const pads = Array.isArray(list) ? list.filter((p): p is string => typeof p === 'string') : [];
  if (!pads.length) return { pads: [fallback.join('\n')], open: 0 };
  const open: unknown = has ? Reflect.get(saved, 'open') : 0;
  return { pads, open: typeof open === 'number' && open in pads ? open : 0 };
}

/** As many tabs as fit on a narrow panel. */
const MAX_PADS = 6;
const COPIED_MS = 1100;
const CLEAR_ARM_MS = 2500;
const SAVE_AFTER_MS = 200;
const COPY_ICON = renderIcon('Copy', { size: 11 });
const DONE_ICON = renderIcon('Check', { size: 11, strokeWidth: 2.5 });

/**
 * Scratchpads in tabs, with line numbers and a copy button on every line.
 * All the text is in one text box, so highlighting, undo and the arrow keys work as anywhere else. Under it lies the same
 * text again, invisible and with the same line breaks, which holds the numbers and the buttons at the height of their line.
 */
export class SmartCallPad {
  wrap: boolean;
  private readonly container: HTMLElement;
  private readonly onSave: (pads: string[], open: number) => void;
  private readonly onSaveWrap: (wrap: boolean) => void;
  private readonly onCopy: (text: string) => Promise<boolean>;
  private readonly text: HTMLTextAreaElement;
  private readonly rowsBox: HTMLElement;
  private readonly linesBox: HTMLElement;
  private readonly tabs: HTMLElement;
  private readonly newBtn: HTMLButtonElement;
  private readonly wrapBtn: HTMLElement;
  /** The text of the open pad is the one in the text box. */
  private pads: string[];
  private openPad: number;
  private readonly clearBtn: HTMLElement;
  private readonly copyBtn: HTMLButtonElement;
  private saveTimer: ReturnType<typeof setTimeout> | undefined;
  private clearTimer: ReturnType<typeof setTimeout> | undefined;
  private copiedTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(options: CallPadOptions) {
    this.container = options.container;
    this.wrap = options.initialWrap ?? true;
    this.onSave = options.onSave ?? (() => {});
    this.onSaveWrap = options.onSaveWrap ?? (() => {});
    this.onCopy = options.onCopy ?? (async () => false);
    this.container.innerHTML = `
      <div class="callpad-header">
        <div class="callpad-tabs" role="group" aria-label="Callpads"></div>
        <button type="button" class="callpad-btn callpad-new" title="New Callpad" aria-label="New Callpad">${renderIcon('Plus', { size: 14 })}</button>
        <button type="button" class="callpad-btn" id="callpadBtnClose" title="Close (Esc)" aria-label="Close Callpad">${renderIcon('X', { size: 14 })}</button>
      </div>
      <div class="callpad-lines" id="callpadLines">
        <div class="callpad-sheet"><div class="callpad-rows"></div><textarea aria-label="Callpad" placeholder="Type or paste here" spellcheck="false"></textarea></div>
      </div>
      <div class="callpad-footer">
        <button type="button" class="callpad-btn callpad-btn-trash" id="callpadBtnClear">${renderIcon('Trash2', { size: 14 })}</button>
        <button type="button" class="callpad-btn callpad-wrap-btn" id="callpadWrapBtn" title="Show long lines in full" aria-label="Show long lines in full">${renderIcon('TextWrap', { size: 14 })}</button>
        <button type="button" class="callpad-copy" id="callpadBtnCopyAll"></button>
      </div>`;
    const find = <T extends HTMLElement>(selector: string, type: new () => T): T => {
      const el = this.container.querySelector(selector);
      if (!(el instanceof type)) throw new Error(`Callpad has no ${selector}`);
      return el;
    };
    this.text = find('textarea', HTMLTextAreaElement);
    this.rowsBox = find('.callpad-rows', HTMLElement);
    this.linesBox = find('#callpadLines', HTMLElement);
    this.tabs = find('.callpad-tabs', HTMLElement);
    find('#callpadBtnClose', HTMLElement).addEventListener('click', () => options.onClose?.());
    this.newBtn = find('.callpad-new', HTMLButtonElement);
    this.wrapBtn = find('#callpadWrapBtn', HTMLElement);
    this.clearBtn = find('#callpadBtnClear', HTMLElement);
    this.copyBtn = find('#callpadBtnCopyAll', HTMLButtonElement);

    this.pads = options.initialPads?.length ? [...options.initialPads] : [''];
    this.openPad = options.initialOpen ?? 0;
    this.text.value = this.pads[this.openPad] ?? '';
    this.listen();
    this.showWrap();
    this.draw();
  }

  private listen(): void {
    const { text, linesBox } = this;
    text.addEventListener('input', () => this.changed());
    // Leaving the box: do not wait, the page may be closing.
    text.addEventListener('change', () => this.saveNow());
    text.addEventListener('keydown', e => { if (e.repeat && this.crossesLine(e.key)) e.preventDefault(); });
    for (const type of ['focus', 'blur']) text.addEventListener(type, () => this.showPlace());
    document.addEventListener('selectionchange', this.showPlace);
    document.addEventListener('click', this.onDocClick);

    linesBox.addEventListener('mousemove', e => this.point(e.clientY));
    linesBox.addEventListener('mouseleave', () => this.point(-1));
    linesBox.addEventListener('mousedown', e => {
      if (e.target === text || !(e.target instanceof Element)) return;
      // The numbers and buttons must not take the caret away.
      e.preventDefault();
      if (e.target.closest('button')) return;
      const row = e.target.closest('.callpad-row');
      if (row) this.focusLine(this.rows().indexOf(row));
      else this.focusEnd();
    });
    linesBox.addEventListener('click', e => {
      const button = e.target instanceof Element ? e.target.closest('.callpad-cp-btn') : null;
      const row = button?.closest('.callpad-row');
      if (button && row) void this.copyLine(button, this.rows().indexOf(row));
    });

    this.tabs.addEventListener('click', e => {
      const tab = e.target instanceof Element ? e.target.closest('button') : null;
      if (!tab) return;
      this.show(Number(tab.dataset.pad));
      this.focusEnd();
    });
    this.newBtn.addEventListener('click', () => {
      this.addPad();
      this.focusEnd();
    });
    this.wrapBtn.addEventListener('click', () => {
      this.wrap = !this.wrap;
      this.showWrap();
      this.onSaveWrap(this.wrap);
    });
    this.copyBtn.addEventListener('mousedown', e => e.preventDefault());
    this.copyBtn.addEventListener('click', () => { void this.copyAll(); });
    this.clearBtn.addEventListener('click', () => {
      if (!this.text.value.trim()) return this.removePad();
      if (!this.clearBtn.classList.contains('armed')) return this.arm(true);
      this.arm(false);
      this.erase();
    });
  }

  private readonly onDocClick = (e: MouseEvent): void => {
    if (e.target instanceof Node && !this.clearBtn.contains(e.target)) this.arm(false);
  };

  /** A held key stops at the end of its line, so that it cannot run through the whole pad. */
  private crossesLine(key: string): boolean {
    const { value, selectionStart: at, selectionEnd } = this.text;
    if (key === 'Enter') return true;
    if (at !== selectionEnd) return false;
    return (key === 'Backspace' && value[at - 1] === '\n') || (key === 'Delete' && value[at] === '\n');
  }

  private getLines(): string[] { return this.text.value.split('\n'); }

  getPads(): string[] { return this.pads.map((pad, i) => (i === this.openPad ? this.text.value : pad)); }

  setPads(pads: string[], open = 0): void {
    this.pads = pads.length ? [...pads] : [''];
    this.openPad = Math.min(open, this.pads.length - 1);
    this.text.value = this.pads[this.openPad] ?? '';
    this.changed();
  }

  private show(i: number): void {
    this.arm(false);
    if (i !== this.openPad) this.setPads(this.getPads(), i);
  }

  /** Goes to an empty pad, and only makes one when there is none. */
  private addPad(): void {
    const pads = this.getPads();
    const empty = pads.findIndex(pad => !pad.trim());
    if (empty >= 0) this.show(empty);
    else if (pads.length < MAX_PADS) this.setPads([...pads, ''], pads.length);
  }

  private removePad(): void {
    if (this.pads.length < 2) return;
    this.setPads(this.getPads().filter((_, i) => i !== this.openPad), Math.max(0, this.openPad - 1));
    this.focusEnd();
  }

  private drawTabs(): void {
    const pads = this.getPads();
    const focused = this.tabs.contains(document.activeElement);
    this.tabs.replaceChildren(...pads.map((pad, i) => {
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.dataset.pad = String(i);
      // A lone 1 says nothing.
      tab.textContent = pads.length > 1 ? String(i + 1) : 'Callpad';
      tab.title = pad.split('\n').find(line => line.trim())?.slice(0, 60) ?? 'Empty';
      tab.setAttribute('aria-label', `Callpad ${i + 1}`);
      tab.setAttribute('aria-pressed', String(i === this.openPad));
      tab.classList.toggle('has', pad.trim() !== '');
      return tab;
    }));
    this.tabs.classList.toggle('single', pads.length < 2);
    this.tabs.style.setProperty('--n', String(pads.length));
    this.tabs.style.setProperty('--at', String(this.openPad));
    this.newBtn.disabled = pads.length >= MAX_PADS && pads.every(pad => pad.trim());
    const open = this.tabs.children[this.openPad];
    if (focused && open instanceof HTMLElement) open.focus();
  }

  /** Clears in a way that Ctrl+Z can bring back. */
  private erase(): void {
    this.text.focus();
    this.text.select();
    if (this.text.value && !document.execCommand?.('delete')) {
      this.text.value = '';
      this.changed();
    }
  }

  private rows(): Element[] { return [...this.rowsBox.children]; }

  /** The box only gets its new height after the browser has scrolled to the caret, so that is done once more. */
  private showCaret(): void {
    const row = this.rowsBox.querySelector('.on');
    if (!row) return;
    const at = row.getBoundingClientRect();
    const box = this.linesBox.getBoundingClientRect();
    if (at.height > box.height) return;
    if (at.bottom > box.bottom) this.linesBox.scrollTop += at.bottom - box.bottom + 3;
    else if (at.top < box.top) this.linesBox.scrollTop -= box.top - at.top + 3;
  }

  private changed(): void {
    this.draw();
    this.showCaret();
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.saveNow(), SAVE_AFTER_MS);
  }

  private saveNow(): void {
    if (this.saveTimer === undefined) return;
    clearTimeout(this.saveTimer);
    this.saveTimer = undefined;
    this.onSave(this.getPads(), this.openPad);
  }

  private draw(): void {
    const lines = this.getLines();
    while (this.rowsBox.children.length > lines.length) this.rowsBox.lastElementChild?.remove();
    while (this.rowsBox.children.length < lines.length) {
      const row = document.createElement('div');
      row.className = 'callpad-row';
      const n = this.rowsBox.children.length + 1;
      row.innerHTML = `<span class="callpad-text" aria-hidden="true"></span><button type="button" class="callpad-cp-btn" tabindex="-1" title="Copy line" aria-label="Copy line ${n}">${COPY_ICON}</button>`;
      this.rowsBox.append(row);
    }
    this.rows().forEach((row, i) => {
      const line = lines[i] ?? '';
      const copy = row.firstElementChild;
      if (copy && copy.textContent !== line) copy.textContent = line;
      row.classList.toggle('has', line.trim() !== '');
    });
    this.drawTabs();
    this.arm(false);
    this.showPlace();
  }

  private showWrap(): void {
    this.wrapBtn.setAttribute('aria-pressed', String(this.wrap));
    this.linesBox.classList.toggle('wrap', this.wrap);
  }

  /** Marks the line with the caret, and says whether the button copies everything or what is highlighted. */
  private readonly showPlace = (): void => {
    const on = document.activeElement === this.text;
    const line = this.text.value.slice(0, this.text.selectionEnd).split('\n').length - 1;
    this.rows().forEach((row, i) => row.classList.toggle('on', on && i === line));
    if (this.copiedTimer === undefined) this.labelCopy();
  };

  private selected(): string {
    return this.text.value.slice(this.text.selectionStart, this.text.selectionEnd);
  }

  private labelCopy(): void {
    this.copyBtn.innerHTML = `${COPY_ICON}<span>Copy</span>`;
    this.copyBtn.title = this.selected().trim() ? 'Copy what is highlighted' : 'Copy all lines';
    this.copyBtn.disabled = !this.text.value.trim();
  }

  private point(y: number): void {
    for (const row of this.rows()) {
      const { top, bottom } = row.getBoundingClientRect();
      row.classList.toggle('over', y >= top && y < bottom);
    }
  }

  private async copyAll(): Promise<void> {
    const text = this.selected().trim() ? this.selected() : formatCallPadCopyAll(this.getLines());
    if (!text) return;
    const ok = await this.onCopy(text);
    this.copyBtn.innerHTML = ok ? `${DONE_ICON}<span>Copied</span>` : '<span>Failed</span>';
    this.copyBtn.classList.toggle('done', ok);
    clearTimeout(this.copiedTimer);
    this.copiedTimer = setTimeout(() => {
      this.copiedTimer = undefined;
      this.copyBtn.classList.remove('done');
      this.labelCopy();
    }, COPIED_MS);
  }

  private async copyLine(button: Element, i: number): Promise<void> {
    const line = this.getLines()[i];
    if (!line || !await this.onCopy(line)) return;
    button.classList.add('done');
    button.innerHTML = DONE_ICON;
    setTimeout(() => {
      button.classList.remove('done');
      button.innerHTML = COPY_ICON;
    }, COPIED_MS);
  }

  private arm(on: boolean): void {
    clearTimeout(this.clearTimer);
    this.clearBtn.classList.toggle('armed', on);
    const isEmpty = !this.text.value.trim();
    const label = on ? 'Click again to clear' : isEmpty ? 'Remove this Callpad' : 'Clear this Callpad';
    this.clearBtn.title = label;
    this.clearBtn.setAttribute('aria-label', label);
    this.clearBtn.toggleAttribute('disabled', isEmpty && this.pads.length < 2);
    if (on) this.clearTimer = setTimeout(() => this.arm(false), CLEAR_ARM_MS);
  }

  private focusLine(i: number): void {
    const end = this.getLines().slice(0, i + 1).join('\n').length;
    this.text.focus();
    this.text.setSelectionRange(end, end);
  }

  focusEnd(): void {
    this.focusLine(this.getLines().length - 1);
    this.linesBox.scrollTop = this.linesBox.scrollHeight;
  }

  destroy(): void {
    document.removeEventListener('selectionchange', this.showPlace);
    document.removeEventListener('click', this.onDocClick);
    for (const timer of [this.saveTimer, this.clearTimer, this.copiedTimer]) clearTimeout(timer);
  }
}
