import type { NoteItem } from '../types/index.js';
import { renderIcon } from './icons.js';
import { automaticName, editedShort, findNotes, noteName, wordsOf, type FoundNote } from './notes.js';
import { escapeHtml, escapeRegExp } from './utils.js';

export interface NotesBoxDeps {
  notes: () => NoteItem[];
  /** The note that is open. */
  current: () => NoteItem;
  open: (note: NoteItem) => void;
  create: (name: string) => void;
  /** '' goes back to the automatic name. */
  rename: (note: NoteItem, name: string) => void;
  remove: (note: NoteItem) => void;
}

type Row = FoundNote | { create: string };
let boxes = 0;

/** The name of the open note, which is also the search for all notes. Works like the vet box. */
export class NotesBox {
  private readonly input: HTMLInputElement;
  private readonly list: HTMLElement;
  private readonly id = `notes${++boxes}`;
  private query = '';
  private rows: Row[] = [];
  private marked = 0;
  private renaming: { note: NoteItem; input: HTMLInputElement; was: string } | null = null;
  isOpen = false;

  constructor(private readonly root: HTMLElement, private readonly deps: NotesBoxDeps) {
    root.innerHTML = `
      <div class="nb-box">
        <input type="text" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="${this.id}" aria-label="Search notes"
          placeholder="Search or new note" autocomplete="off" spellcheck="false">
        <button type="button" tabindex="-1" aria-label="All notes" title="All notes (Ctrl+K)">${renderIcon('ChevronDown', { size: 15 })}</button>
      </div>
      <div class="nb-list" id="${this.id}" role="listbox" hidden></div>`;
    const input = root.querySelector('input'), box = root.querySelector('.nb-box'), toggle = root.querySelector('button'), list = root.querySelector('.nb-list');
    if (!input || !box || !toggle || !(list instanceof HTMLElement)) throw new Error('Notes box is incomplete');
    this.input = input;
    this.list = list;

    box.addEventListener('click', e => { if (!(e.target instanceof Node && toggle.contains(e.target))) this.open(); });
    // Keeps the focus where it is, so that the list does not close before the click.
    toggle.addEventListener('mousedown', e => e.preventDefault());
    toggle.addEventListener('click', () => {
      if (this.isOpen) {
        this.close();
        // Otherwise the name stays highlighted.
        input.blur();
      } else this.focus();
    });
    input.addEventListener('focus', () => input.select());
    input.addEventListener('input', () => {
      const typed = input.value;
      this.open();
      input.value = this.query = typed;
      this.marked = 0;
      this.draw();
    });
    input.addEventListener('keydown', e => this.onKey(e));
    list.addEventListener('mousedown', e => { if (e.target !== this.renaming?.input) e.preventDefault(); });
    list.addEventListener('click', e => this.onClick(e));
    root.addEventListener('focusout', () => {
      // Read once the focus has arrived somewhere.
      setTimeout(() => { if (this.isOpen && document.hasFocus() && !root.contains(document.activeElement)) this.close(); });
    });
    document.addEventListener('pointerdown', e => {
      if (this.isOpen && e.target instanceof Element && !root.contains(e.target) && !e.target.closest('.msg-line')) this.close();
    });
    this.showName();
  }

  /** Puts the cursor in the box with the list open. */
  focus(): void {
    this.input.focus();
    this.input.select();
    this.open();
  }

  /** Shows the name of the open note, unless something is being searched. */
  showName(): void { if (!this.query) this.input.value = noteName(this.deps.current()); }

  /** The notes changed. */
  refresh(): void {
    this.showName();
    if (this.isOpen) this.draw();
  }

  close(): void {
    this.endRename(true);
    this.isOpen = false;
    this.query = '';
    this.list.hidden = true;
    this.root.classList.remove('open');
    this.input.setAttribute('aria-expanded', 'false');
    this.input.removeAttribute('aria-activedescendant');
    this.showName();
  }

  private open(): void {
    if (this.isOpen) return;
    this.isOpen = true;
    this.list.hidden = false;
    this.root.classList.add('open');
    this.input.setAttribute('aria-expanded', 'true');
    this.marked = Math.max(0, this.deps.notes().indexOf(this.deps.current()));
    this.draw();
    this.mark(true);
  }

  private highlight(text: string): string {
    const words = wordsOf(this.query);
    if (!words.length) return escapeHtml(text);
    // Split before escaping, so that a search never matches inside an entity.
    return text.split(new RegExp(`(${words.map(escapeRegExp).join('|')})`, 'gi'))
      .map((part, i) => (i % 2 ? `<mark>${escapeHtml(part)}</mark>` : escapeHtml(part))).join('');
  }

  private draw(): void {
    const { notes, current } = this.deps;
    const typed = this.query.trim();
    const isNew = typed !== '' && !notes().some(n => noteName(n).toLowerCase() === typed.toLowerCase());
    this.rows = [...findNotes(notes(), this.query), ...(isNew ? [{ create: typed }] : [])];
    this.marked = Math.max(0, Math.min(this.marked, this.rows.length - 1));
    const top = this.list.scrollTop;
    this.list.innerHTML = this.rows.map((row, i) => {
      const at = `data-row="${i}" id="${this.id}-${i}"`;
      if ('create' in row) return `<div class="nb-row nb-create" ${at} role="option"><button type="button" tabindex="-1">+ Create “${escapeHtml(row.create)}”</button></div>`;
      if (row.note === this.renaming?.note) return `<div class="nb-row" ${at}></div>`;
      const isCurrent = row.note === current();
      const name = escapeHtml(row.name);
      return `<div class="nb-row${isCurrent ? ' on' : ''}" ${at} role="option" aria-selected="${isCurrent}">
        <button type="button" tabindex="-1"><b>${this.highlight(row.name)}</b><small>${this.highlight(row.preview)}</small></button>${isCurrent ? renderIcon('Check', { size: 13, strokeWidth: 2.6 }) : ''}
        <time>${editedShort(row.note.updatedAt)}</time>
        <span class="nb-acts"><button type="button" data-act="rename" title="Rename" aria-label="Rename ${name}">${renderIcon('Pencil', { size: 14 })}</button>
        <button type="button" data-act="remove" title="Delete" aria-label="Delete ${name}">${renderIcon('Trash2', { size: 14 })}</button></span></div>`;
    }).join('');
    this.list.scrollTop = top;
    this.mark();
  }

  private mark(scroll = false): void {
    [...this.list.children].forEach((row, i) => row.classList.toggle('cur', i === this.marked));
    const row = this.list.children[this.marked];
    if (scroll) row?.scrollIntoView({ block: 'nearest' });
    this.input.setAttribute('aria-activedescendant', row?.id ?? '');
  }

  private onKey(e: KeyboardEvent): void {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!this.isOpen) return this.open();
      const count = this.rows.length;
      if (count) this.marked = (this.marked + (e.key === 'ArrowDown' ? 1 : -1) + count) % count;
      this.mark(true);
    } else if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      if (this.isOpen) this.pick(this.rows[this.marked]);
      else this.open();
    }
  }

  private onClick(e: MouseEvent): void {
    const target = e.target instanceof Element ? e.target : null;
    const row = this.rows[Number(target?.closest<HTMLElement>('[data-row]')?.dataset.row)];
    if (!row || target === this.renaming?.input) return;
    const act = target?.closest<HTMLElement>('[data-act]')?.dataset.act;
    if ('create' in row || !act) return this.pick(row);
    if (act === 'rename') return this.rename(row.note);
    this.endRename(true);
    this.deps.remove(row.note);
    // The button that had the focus is gone.
    this.input.focus();
  }

  private pick(row: Row | undefined): void {
    if (!row) return;
    this.close();
    if ('create' in row) this.deps.create(row.create);
    else this.deps.open(row.note);
  }

  private rename(note: NoteItem): void {
    this.endRename(true);
    const input = document.createElement('input');
    input.type = 'text';
    input.value = noteName(note);
    input.placeholder = automaticName(note);
    input.setAttribute('aria-label', 'New name');
    this.renaming = { note, input, was: input.value };
    this.draw();
    const at = this.rows.findIndex(row => 'note' in row && row.note === note);
    this.list.children[at]?.append(input);
    input.focus();
    input.select();
    input.addEventListener('keydown', e => {
      if (e.key !== 'Enter' && e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      this.endRename(e.key === 'Enter');
      this.marked = at;
      this.draw();
      this.input.focus();
    });
  }

  /** Without a change, an automatic name stays automatic. */
  private endRename(save: boolean): void {
    const { renaming } = this;
    if (!renaming) return;
    this.renaming = null;
    const name = renaming.input.value.trim();
    if (save && name !== renaming.was) this.deps.rename(renaming.note, name);
    this.showName();
  }
}
