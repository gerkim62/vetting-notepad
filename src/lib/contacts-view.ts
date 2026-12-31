import {
  addParts, choices, emptyDraft, findParts, finishCodes, finishPhones, isBlank, listed, LONGEST_NAME, pickContact, sameDraft, saveState, typeOrg,
  type Draft
} from './contact-draft.js';
import {
  addContact, dayOf, emptyBook, initials, nameKey, otherContacts, removeContact, sameName, startDay, topContacts,
  type Contact, type ContactBook
} from './contacts.js';
import { renderIcon } from './icons.js';
import { escapeHtml, smsCount } from './utils.js';

interface SayAction { label: string; run: () => void }

export interface ContactsDeps {
  /** Says what the saved list is for, while it is empty. */
  about: () => string;
  load: () => Promise<ContactBook>;
  save: (book: ContactBook) => Promise<unknown>;
  /** The boxes belong to the customer, so they are kept with the customer's details and not here. */
  getDraft: () => Draft;
  /** `isPicked`: nothing but a saved organization, which takes one click to put back. */
  setDraft: (draft: Draft, isPicked: boolean) => void;
  /** The SMS. Without a code it only gives the contact details. */
  smsText: (org: string, phones: string, codes: string, isMany: boolean, paybill: string) => string;
  /** Copies the SMS. False when the clipboard refused it. */
  copy: (text: string, draft: Draft) => Promise<boolean>;
  setReady: (isReady: boolean) => void;
  focusCopy: () => void;
  countPaste: () => void;
  say: (text: string, action?: SayAction) => void;
}

const FIELDS = ['codes', 'org', 'phones', 'paybill'] as const;
type Field = typeof FIELDS[number];
const isField = (name: string | undefined): name is Field => FIELDS.some(f => f === name);
const LISTS = [
  { field: 'codes', text: 'codeText', hint: 'Only for a reversal', wrong: 'Not an M-PESA code' },
  { field: 'phones', text: 'phoneText', hint: '07… or 020…', wrong: 'Not a phone number' }
] as const;
const BURST_MS = 1000;
const MOST_STEPS = 100;
/** Stand in for what is still missing in the preview. */
const GAPS = { '\u0001': 'organization', '\u0002': 'phone', '\u0003': 'code' };

const row = (field: Field, label: string, extra: string, isNeeded: boolean): string => `
  <div class="item-row" data-field="${field}">
    <div class="field-container"><div class="material-field expanded has-value">
      <label class="mat-label" for="ct-${field}"><span class="mat-label-text"><span class="mat-label-main">${label}</span>${isNeeded ? ' <span class="req-mark">*</span>' : ''}</span></label>
      <div class="ct-meta"></div>
      <div class="ct-chips"><input id="ct-${field}" data-in="${field}" autocomplete="off" spellcheck="false" ${extra}></div>
      <div class="mat-underline-continuous"></div>
    </div></div>
    <button type="button" class="paste-btn" tabindex="-1" data-paste="${field}" data-tip="Paste" aria-label="Paste ${label}">${renderIcon('ClipboardPaste', { size: 12 })}</button>
  </div>`;

const HTML = `
  <div class="ct-main">
    <div class="ct-peek"><div class="ct-peek-box">${renderIcon('Search', { size: 13 })}<input id="ct-peek" data-in="org" autocomplete="off" spellcheck="false" aria-label="Find an organization" placeholder="Name, paybill or phone"></div></div>
    ${row('codes', 'M-PESA codes', '', false)}
    ${row('org', 'Organization', `placeholder="Name" maxlength="${LONGEST_NAME}"`, true)}
    ${row('phones', 'Phones', 'inputmode="tel"', true)}
    ${row('paybill', 'Paybill number', 'placeholder="Optional" inputmode="numeric" maxlength="7"', false)}
    <div id="ctList"></div>
  </div>
  <div class="ct-sms" id="ctSms" hidden></div>`;

const plural = (count: number, word: string): string => (count ? `${count} ${word}${count > 1 ? 's' : ''}` : '');

/** Boxes for the SMS that sends a customer to an organization, with the saved organizations below them. */
export class ContactsView {
  private book = emptyBook();
  private draft = emptyDraft();
  /** The SMS as it would be copied now. Empty while something is missing. */
  private sms = '';
  private marked = 0;
  /** What was just added, to show it for a moment. */
  private shownChips = new Set<string>();
  private past: Draft[] = [];
  private future: Draft[] = [];
  private burst = { kind: '', at: 0 };
  private wasFocusedByClick = false;

  constructor(private readonly root: HTMLElement, private readonly deps: ContactsDeps) {
    root.innerHTML = HTML;
    this.bind();
  }

  /** Shows the view. Called again whenever the customer's details changed. */
  async render(focus = false): Promise<void> {
    const draft = this.deps.getDraft();
    if (!sameDraft(draft, this.draft)) {
      this.past = [];
      this.future = [];
      this.draft = draft;
    }
    this.draw();
    this.book = await this.deps.load();
    // The order only changes while nothing is picked.
    if (isBlank(this.draft) && startDay(this.book, dayOf(new Date()))) await this.deps.save(this.book);
    this.draw();
    if (focus) this.focusNext();
  }

  /** Copies the SMS, or says what is missing and goes there. */
  submit(): void {
    this.finish('codes');
    this.finish('phones');
    const { codeText, phoneText, org, phones } = this.draft;
    // A code that is not whole must not be left out silently: the SMS would no longer be about a reversal.
    if (codeText.trim()) this.stop('Not an M-PESA code', 'codes');
    else if (!nameKey(org)) this.stop('Add the organization', 'org');
    else if (phoneText.trim()) this.stop('Not a phone number', 'phones');
    else if (phones.length === 0) this.stop('Add a phone', 'phones');
    else void this.copy();
  }

  async pasteFrom(field?: Field): Promise<void> {
    let text: string;
    try {
      text = await navigator.clipboard.readText();
    } catch {
      this.input(field ?? 'codes').focus();
      this.deps.say('Press Ctrl+V to paste');
      return;
    }
    this.take(text, field);
  }

  /** Sorts what was copied into the boxes, whichever box it was pasted in. Nothing that is there is lost. */
  take(text: string, field?: Field): void {
    this.deps.countPaste();
    const before = this.draft;
    const found = findParts(text);
    if (field === 'org' && !found.org && !found.codes.length && !found.phones.length && !found.paybill) found.org = text.replace(/\s+/g, ' ').trim().slice(0, LONGEST_NAME);
    if (field === 'phones' && !found.phones.length) {
      const { phones, phoneText } = finishPhones({ ...emptyDraft(), phoneText: text.trim() }, false);
      if (!phoneText) found.phones = phones;
    }
    const next = addParts(before, this.book, found, field === 'org');
    const hasFound = found.codes.length + found.phones.length > 0 || found.paybill !== '' || found.org !== '';
    if (!hasFound) this.deps.say(!text.trim() ? 'Nothing to paste' : field === 'codes' ? 'No M-PESA code in what you copied' : field === 'phones' ? 'Not a phone number' : 'Nothing to use in what you copied');
    else if (sameDraft(next, before)) this.deps.say('Already there');
    else {
      this.change(next);
      const added = [next.org !== before.org ? next.org : '', plural(next.codes.length - before.codes.length, 'code'),
        plural(next.phones.filter(p => !before.phones.includes(p)).length, 'phone'), next.paybill !== before.paybill ? `paybill ${next.paybill}` : ''].filter(Boolean);
      this.sayWithUndo(`Added ${added.join(', ')}`, before);
    }
    if (hasFound) this.focusNext();
  }

  private input(field: Field): HTMLInputElement { return this.el<HTMLInputElement>(`ct-${field}`); }
  private el<T extends HTMLElement>(id: string): T {
    const found = this.root.querySelector<T>(`#${id}`);
    if (!found) throw new Error(`Missing #${id}`);
    return found;
  }
  private rows(): Contact[] { return choices(this.draft, this.book, [...topContacts(this.book), ...otherContacts(this.book)]).list; }

  private stop(text: string, field: Field): void {
    this.deps.say(text);
    this.input(field).focus();
  }

  /** The first box that still needs something, or the Copy button. */
  private focusNext(): void {
    const { codes, org, phones } = this.draft;
    if (codes.length && !nameKey(org)) this.input('org').focus();
    else if (!codes.length) this.input('codes').focus();
    else if (!phones.length) this.input('phones').focus();
    else this.deps.focusCopy();
  }

  private put(draft: Draft): void {
    this.draft = draft;
    this.deps.setDraft(draft, this.isOnlyPicked());
    this.draw();
  }
  private isOnlyPicked(): boolean {
    const { codes, codeText, phoneText } = this.draft;
    return !codes.length && !codeText && !phoneText && saveState(this.draft, this.book) === 'saved';
  }

  /** `kind`: typing in one box, which is one step for Ctrl+Z while it goes on. */
  private change(next: Draft, kind = ''): void {
    if (sameDraft(next, this.draft)) return;
    const at = Date.now();
    if (!kind || kind !== this.burst.kind || at - this.burst.at > BURST_MS) {
      this.past.push(this.draft);
      if (this.past.length > MOST_STEPS) this.past.shift();
    }
    this.burst = { kind, at };
    this.future = [];
    this.put(next);
  }
  private step(isRedo: boolean): void {
    const [from, to] = isRedo ? [this.future, this.past] : [this.past, this.future];
    const next = from.pop();
    if (!next) return;
    to.push(this.draft);
    this.burst.kind = '';
    this.put(next);
  }

  private sayWithUndo(text: string, before: Draft): void {
    const steps = this.past;
    this.deps.say(text, { label: 'Undo', run: () => {
      // Not for the next customer.
      if (steps === this.past) this.change(before);
    } });
  }

  private finish(field: Field): void {
    if (field === 'codes') this.change(finishCodes(this.draft));
    else if (field === 'phones') this.change(finishPhones(this.draft, false));
    else if (field === 'org') {
      const same = sameName(this.book, this.draft.org);
      if (same && this.draft.phones.length === 0) this.change(pickContact(this.draft, this.book, same));
    }
  }

  private pick(contact: Contact): void {
    this.marked = 0;
    this.change(pickContact(this.draft, this.book, contact));
    // The boxes filled themselves while you were looking at the list, so they say so for a moment.
    for (const field of ['org', 'phones', 'paybill'] as const) {
      const el = this.input(field).closest('.material-field');
      if (!el || !this.draft[field].length) continue;
      el.classList.remove('ct-filled');
      void el.clientWidth;                       // so a second pick plays the animation again
      el.classList.add('ct-filled');
      setTimeout(() => el.classList.remove('ct-filled'), 700);
    }
    // The list is done with; the boxes are what matters now. scrollTop, not scrollTo, which
    // jsdom does not have: a throw here would take focusNext down with it.
    const main = this.root.querySelector('.ct-main');
    if (main instanceof HTMLElement) main.scrollTop = 0;
    this.focusNext();
  }

  private bind(): void {
    this.root.querySelector('.ct-main')?.addEventListener('scroll', () => this.syncPeek(), { passive: true });
    this.root.addEventListener('click', e => this.onClick(e));
    this.root.addEventListener('input', e => { if (e.target instanceof HTMLInputElement) this.onInput(e.target); });
    this.root.addEventListener('keydown', e => { if (e.target instanceof HTMLInputElement) this.onKey(e, e.target); });
    this.root.addEventListener('focusin', e => { this.wasFocusedByClick = e.target === this.input('org'); });
    this.root.addEventListener('focusout', e => {
      const field = e.target instanceof HTMLInputElement ? e.target.dataset.in : undefined;
      if (!isField(field)) return;
      this.finish(field);
      // Only now is a half-typed value wrong.
      requestAnimationFrame(() => this.draw());
    });
    this.root.addEventListener('paste', e => {
      const field = e.target instanceof HTMLInputElement ? e.target.dataset.in : undefined;
      if (!isField(field)) return;
      const text = e.clipboardData?.getData('text') ?? '';
      const found = findParts(text);
      // A name goes in where the cursor is, as anywhere else.
      if (field === 'org' && !found.codes.length && !found.phones.length && !found.paybill && !/\n/.test(text.trim())) return;
      e.preventDefault();
      this.take(text, field);
    });
  }

  private onClick(e: MouseEvent): void {
    const target = e.target instanceof Element ? e.target : null;
    const button = target?.closest<HTMLElement>('button');
    if (!button) {
      const org = this.input('org');
      // The first click marks the whole name, so that another one can be typed over it.
      if (target === org && this.wasFocusedByClick && org.selectionStart === org.selectionEnd) org.select();
      this.wasFocusedByClick = false;
      if (target !== org) target?.closest('.ct-chips')?.querySelector('input')?.focus();
      return;
    }
    const { paste, chip, contact, remove, save, inSms } = button.dataset;
    if (inSms) this.change({ ...this.draft, inSms: !this.draft.inSms });
    else if (isField(paste)) void this.pasteFrom(paste);
    else if (chip) this.removeChip(chip);
    else if (save) void this.save(save === 'new');
    else if (remove) void this.remove(remove);
    else if (contact) {
      const found = this.book.contacts.find(c => c.id === contact);
      if (found) this.pick(found);
    }
  }

  private removeChip(value: string): void {
    const before = this.draft;
    const field = before.codes.includes(value) ? 'codes' : 'phones';
    this.change({ ...before, [field]: before[field].filter(x => x !== value) });
    this.input(field).focus();
    this.sayWithUndo(`${value} removed`, before);
  }

  private onInput(input: HTMLInputElement): void {
    const field = input.dataset.in;
    if (!isField(field)) return;
    this.marked = 0;
    const { draft } = this;
    if (field === 'org') this.change(typeOrg(draft, this.book, input.value), field);
    else if (field === 'paybill') this.change({ ...draft, paybill: input.value.replace(/\D/g, '') }, field);
    else if (field === 'codes') {
      const typed = { ...draft, codeText: input.value };
      const done = finishCodes(typed);
      this.change(done.codes.length > draft.codes.length || !done.codeText ? done : typed, field);
    } else this.change(finishPhones({ ...draft, phoneText: input.value }, true), field);
    // Cleaned, or already there.
    this.draw();
  }

  private onKey(e: KeyboardEvent, input: HTMLInputElement): void {
    const field = input.dataset.in;
    if (!isField(field) || e.isComposing) return;
    const key = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (key === 'z' || (key === 'y' && !e.shiftKey))) {
      e.preventDefault();
      this.step(key === 'y' || e.shiftKey);
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Backspace' && !input.value && (field === 'codes' || field === 'phones')) {
      const last = this.draft[field].at(-1);
      if (!last) return;
      e.preventDefault();
      // Back into the box without its last character, so that one wrong character is not a whole value again.
      this.change({ ...this.draft, [field]: this.draft[field].slice(0, -1), [field === 'codes' ? 'codeText' : 'phoneText']: last.slice(0, -1) });
    } else if (field === 'org' && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      this.marked = Math.max(0, Math.min(this.marked + (e.key === 'ArrowDown' ? 1 : -1), this.rows().length - 1));
      this.draw();
      this.root.querySelector('.cur')?.scrollIntoView?.({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const found = field === 'org' && nameKey(this.draft.org) ? this.rows()[this.marked] : undefined;
      if (found) this.pick(found);
      else this.enter(field, input);
    }
  }

  private enter(field: Field, input: HTMLInputElement): void {
    const hadText = field !== 'org' && field !== 'paybill' && input.value.trim() !== '';
    this.finish(field);
    // Stays for one more value, or to correct this one.
    if (hadText) return;
    const next = FIELDS[FIELDS.indexOf(field) + 1];
    if (next) this.input(next).focus();
    else this.deps.focusCopy();
  }

  private setHtml(el: Element | null, html: string): void {
    // A click on something that is drawn again between press and release would be lost.
    if (el && this.drawn.get(el) !== html) {
      el.innerHTML = html;
      this.drawn.set(el, html);
    }
  }
  private readonly drawn = new WeakMap<Element, string>();

  private draw(): void {
    const { draft, book } = this;
    for (const list of LISTS) this.drawChips(list.field, draft[list.field], draft[list.text], list.hint, list.wrong);
    for (const field of ['org', 'paybill'] as const) {
      const input = this.input(field);
      if (input.value !== draft[field]) input.value = draft[field];
      input.closest('.material-field')?.classList.toggle('status-passed', draft[field].trim() !== '');
    }
    const peek = this.el<HTMLInputElement>('ct-peek');
    if (document.activeElement !== peek && peek.value !== draft.org) peek.value = draft.org;
    this.syncPeek();
    this.setHtml(this.root.querySelector('[data-field="org"] .ct-meta'), this.saveHtml());
    this.setHtml(this.root.querySelector('[data-field="paybill"] .ct-meta'), this.paybillHtml());
    this.drawList(book);
    this.drawSms();
  }

  private drawChips(field: 'codes' | 'phones', values: string[], text: string, hint: string, wrong: string): void {
    const input = this.input(field);
    const box = input.parentElement;
    const shown = [...(box?.querySelectorAll<HTMLElement>('.ct-chip') ?? [])];
    if (shown.map(c => c.dataset.value).join() !== values.join()) {
      for (const chip of shown) chip.remove();
      input.insertAdjacentHTML('beforebegin', values.map(v => `<span class="ct-chip${this.shownChips.has(v) ? '' : ' fresh'}" data-value="${escapeHtml(v)}">${escapeHtml(v)}<button type="button" tabindex="-1" data-chip="${escapeHtml(v)}" aria-label="Remove ${escapeHtml(v)}">${renderIcon('X', { size: 11, strokeWidth: 2.4 })}</button></span>`).join(''));
      for (const chip of shown) if (chip.dataset.value) this.shownChips.delete(chip.dataset.value);
      for (const v of values) this.shownChips.add(v);
    }
    if (input.value !== text) input.value = text;
    input.placeholder = values.length ? 'Add another' : hint;
    const isWrong = text.trim() !== '' && document.activeElement !== input;
    const frame = input.closest('.material-field');
    frame?.classList.toggle('status-passed', values.length > 0 && !isWrong);
    frame?.classList.toggle('status-failed', isWrong);
    this.setHtml(this.root.querySelector(`[data-field="${field}"] .ct-meta`), isWrong ? `<span class="wrong">${wrong}</span>` : values.length > 1 ? String(values.length) : '');
  }

  private saveHtml(): string {
    const state = saveState(this.draft, this.book);
    if (state === 'none') return '';
    if (state === 'saved') return `<span class="ok">${renderIcon('Check', { size: 11, strokeWidth: 2.6 })}Saved</span>`;
    const button = (act: string, text: string) => `<button type="button" data-save="${act}">${text}</button>`;
    return state === 'rename' ? button('old', 'Rename') + button('new', 'Save new') : button('old', state === 'update' ? 'Update' : 'Save');
  }

  private drawList(book: ContactBook): void {
    const { list, isGuess } = choices(this.draft, book, [...topContacts(book), ...otherContacts(book)]);
    const isSearch = nameKey(this.draft.org) !== '';
    const item = (c: Contact, i: number) => {
      const text = initials(c.name), id = escapeHtml(c.id);
      return `<div${isSearch && i === this.marked ? ' class="cur"' : ''}><button type="button" class="ct-go" data-contact="${id}"><span class="ct-av${text.length > 3 ? ' long' : ''}" style="--h:${c.hue}" aria-hidden="true">${escapeHtml(text)}</span><span class="ct-text"><b>${escapeHtml(c.name)}</b><small>${escapeHtml([c.paybill, ...c.phones].filter(Boolean).join(' · '))}</small></span></button><button type="button" class="ct-remove" data-remove="${id}" data-tip="Remove" aria-label="Remove ${escapeHtml(c.name)}">${renderIcon('X', { size: 13, strokeWidth: 2.2 })}</button></div>`;
    };
    const empty = book.contacts.length === 0 && isBlank(this.draft) ? `<p class="ct-empty">${escapeHtml(this.deps.about())}</p>` : '';
    this.setHtml(this.el('ctList'), list.length ? `<h3>${isGuess ? 'Did you mean' : 'Saved'}</h3><div class="ct-rows">${list.map(item).join('')}</div>` : empty);
  }

  /** Offers the paybill number to the SMS. It is saved with the organization whether or not it goes. */
  private paybillHtml(): string {
    if (!this.draft.paybill.trim()) return '';
    const on = this.draft.inSms;
    return `<button type="button" class="ct-tog${on ? ' on' : ''}" data-in-sms="1" role="switch" aria-checked="${on}"`
      + ` data-tip="${on ? 'Leave it out of the SMS' : 'Put it in the SMS'}">in SMS</button>`;
  }

  /** The pinned search is for when the boxes are not all on screen; while they are, they do the
   *  finding themselves and it stays out of the way. Measured, so it never guesses at a height. */
  private syncPeek(): void {
    const main = this.root.querySelector('.ct-main');
    const rows = this.root.querySelectorAll('.item-row');
    if (!main || rows.length === 0) return;
    const first = rows.item(0)?.getBoundingClientRect();
    const last = rows.item(rows.length - 1)?.getBoundingClientRect();
    if (!first || !last) return;
    const box = main.getBoundingClientRect();
    const whole = first.top >= box.top - 1 && last.bottom <= box.bottom + 1;
    this.root.classList.toggle('is-tight', !whole);
  }

  private drawSms(): void {
    const { codes, phones, codeText, phoneText } = this.draft;
    const org = this.draft.org.replace(/\s+/g, ' ').trim();
    const hasOrg = nameKey(org) !== '';
    const box = this.el('ctSms');
    box.hidden = !hasOrg && !phones.length && !codes.length && !codeText.trim();
    // A half-typed code is still a code, so the SMS is about a reversal already.
    const shownCodes = codeText.trim() ? [...codes, '\u0003'] : codes;
    const paybill = this.draft.inSms ? this.draft.paybill.trim() : '';
    const text = this.deps.smsText(hasOrg ? org : '\u0001', listed(phones, 'or') || '\u0002', listed(shownCodes, 'and'), shownCodes.length > 1, paybill);
    const isReady = hasOrg && phones.length > 0 && !codeText.trim() && !phoneText.trim();
    this.sms = isReady ? text : '';
    const parts = smsCount(text);
    const about = `${codes.length ? '' : 'No M-PESA code · '}${text.length} characters · ${parts} SMS`;
    const gaps = Object.entries(GAPS).reduce((html, [mark, name]) => html.replaceAll(mark, `<i>${name}</i>`), escapeHtml(text));
    this.setHtml(box, box.hidden ? '' : `${gaps}${isReady ? `<small${parts > 1 ? ' class="many"' : ''}>${about}</small>` : ''}`);
    this.deps.setReady(isReady);
  }

  /** Changes the newest saved list, so that a second notepad window never undoes what was added here. */
  private async edit(change: (book: ContactBook) => void): Promise<void> {
    this.book = await this.deps.load();
    change(this.book);
    await this.deps.save(this.book);
    this.draw();
  }

  private async copy(): Promise<void> {
    this.draw();
    const { sms, draft } = this;
    if (!sms) return;
    if (!await this.deps.copy(sms, draft)) return this.deps.say('Could not copy. Try again.');
    // Copying saves: the organization the agent just sent an SMS to is one they will meet again, and the copy
    // is the moment every field is filled. Before 4.3.1 this was the `?? addContact(...)` fallback; it was
    // dropped there, so nothing could become known except by an explicit Save. Normalised as save() does,
    // so one name cannot become two entries.
    const name = draft.org.replace(/\s+/g, ' ').trim();
    if (name) await this.edit(book => { (sameName(book, name) ?? addContact(book, name, draft.phones, draft.paybill)).uses++; });
  }

  private async save(isNew: boolean): Promise<void> {
    const { draft } = this;
    const name = draft.org.replace(/\s+/g, ' ').trim();
    let id = '', before: Contact | undefined;
    await this.edit(book => {
      const saved = sameName(book, name) ?? (isNew ? undefined : book.contacts.find(c => c.id === draft.from));
      before = saved && structuredClone(saved);
      if (saved) Object.assign(saved, { name, phones: [...draft.phones], paybill: draft.paybill });
      id = (saved ?? addContact(book, name, draft.phones, draft.paybill)).id;
    });
    // Its name is a saved one now, so nothing is being renamed any more.
    if (sameDraft(draft, this.draft)) this.put({ ...draft, org: name, from: '' });
    const old = before;
    this.deps.say(!old ? 'Saved' : old.name === name ? 'Updated' : 'Renamed', { label: 'Undo', run: () => {
      void this.edit(book => {
        const saved = book.contacts.find(c => c.id === id);
        if (old && saved) Object.assign(saved, { name: old.name, phones: old.phones, paybill: old.paybill });
        else if (!old) removeContact(book, id);
      });
    } });
  }

  private async remove(id: string): Promise<void> {
    const contact = this.book.contacts.find(c => c.id === id);
    if (!contact) return;
    const at = this.book.contacts.indexOf(contact), top = [...this.book.top];
    await this.edit(book => removeContact(book, id));
    this.deps.say(`${contact.name} removed`, { label: 'Undo', run: () => {
      void this.edit(book => {
        if (sameName(book, contact.name)) return;
        book.contacts.splice(at, 0, contact);
        book.top = top.filter(x => book.contacts.some(c => c.id === x));
      });
    } });
  }
}
