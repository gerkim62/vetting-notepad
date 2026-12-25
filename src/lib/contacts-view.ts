import {
  addContact, contactPhone, dayOf, emptyBook, findCode, findContacts, initials, isCode, nameKey, otherContacts,
  removeContact, sameName, startDay, topContacts, type Contact, type ContactBook
} from './contacts.js';
import { renderIcon } from './icons.js';
import { escapeHtml } from './utils.js';

interface SayAction { label: string; run: () => void }

export interface ContactsDeps {
  /** Says what the contacts are for, while nothing is saved. */
  about: () => string;
  load: () => Promise<ContactBook>;
  save: (book: ContactBook) => Promise<unknown>;
  /** The code belongs to the customer, so it is kept with the customer's details and not here. */
  getCode: () => string;
  setCode: (code: string) => void;
  /** Copies the SMS. False when the clipboard refused it. */
  copy: (contact: Contact, code: string) => Promise<boolean>;
  say: (text: string, action?: SayAction) => void;
}

type Mode = 'pick' | 'new' | 'edit';

const samePhone = (a: string, b: string): boolean => a === b || (a.length > 8 && a.slice(-9) === b.slice(-9));

const box = (id: string, label: string, hint: string, extra = ''): string => `
  <div class="ct-box"><input id="${id}" placeholder="${hint}" aria-label="${label}" autocomplete="off" spellcheck="false" ${extra}>
  <button type="button" tabindex="-1" data-paste="${id}" title="Paste" aria-label="Paste ${label.toLowerCase()}">${renderIcon('ClipboardPaste', { size: 18 })}</button></div>`;

const HTML = `
  <div class="ct-list">
    <div class="ct-search">${renderIcon('Search', { size: 16 })}<input id="ctSearch" placeholder="Search" aria-label="Search organization or number" autocomplete="off" spellcheck="false"></div>
    <div id="ctList"></div>
  </div>
  <form class="ct-dock" id="ctDock" hidden>
    <div class="ct-who"><span><b id="ctTitle"></b><small id="ctNumber"></small></span><button type="button" id="ctClose" aria-label="Close">${renderIcon('X', { size: 16 })}</button></div>
    <div class="ct-group">${box('ctName', 'Organization', 'Organization')}
    ${box('ctPhone', 'Phone', 'Phone', 'inputmode="tel"')}
    ${box('ctCode', 'M-PESA code', 'M-PESA code', 'maxlength="10"')}</div>
    <div class="ct-end">
      <button type="button" class="ct-link" id="ctEdit">Edit</button>
      <button type="button" class="ct-link" id="ctRemove">Remove</button>
      <button class="ct-go" id="ctGo">${renderIcon('Copy', { size: 17 })}${renderIcon('Check', { size: 17 })}<span id="ctGoText">Copy Text</span></button>
    </div>
  </form>`;

/** The saved contacts of one type: pick an organization, add the M-PESA code, copy the SMS. */
export class ContactsView {
  private book = emptyBook();
  private mode: Mode = 'pick';
  private currentId = '';
  private marked = 0;
  /** The code of the last copied SMS. The next pick starts without it. */
  private sent = '';
  private copiedTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly root: HTMLElement, private readonly deps: ContactsDeps) {
    root.innerHTML = HTML;
    this.bind();
  }

  /** Shows the view. Called again whenever the customer's details changed. */
  async render(focus = false): Promise<void> {
    if (this.code.value.trim().toUpperCase() !== this.deps.getCode()) this.code.value = this.deps.getCode();
    this.showDock();
    this.book = await this.deps.load();
    // The circles only change while nothing is picked.
    if (this.dock.hidden && startDay(this.book, dayOf(new Date()))) await this.deps.save(this.book);
    this.showList();
    if (focus) this.search.focus();
  }

  /** Closes the panel. Returns whether it was open. */
  close(): boolean {
    if (this.dock.hidden) return false;
    this.currentId = '';
    this.mode = 'pick';
    this.dock.hidden = true;
    this.search.value = '';
    this.marked = 0;
    this.showDock();
    this.showList();
    this.search.focus();
    return true;
  }

  /** A new customer: closes a picked contact, but keeps one that is still being typed. */
  nextCustomer(): void {
    if (this.mode === 'pick' && !this.dock.hidden) this.close();
  }

  submit(): void {
    if (this.dock.hidden) this.deps.say('Pick an organization first');
    else if (this.go.disabled) this.deps.say(this.hasDetails() ? 'Add the M-PESA code' : 'Add the organization and phone');
    else this.dock.requestSubmit();
  }

  /** Takes the code out of any text. Says so when there is none. */
  takeCode(text: string): boolean {
    const code = findCode(text);
    if (!code) {
      this.deps.say('No M-PESA code in what you copied');
      return false;
    }
    this.code.value = code;
    this.onInput();
    return true;
  }

  private el<T extends HTMLElement>(id: string): T {
    const found = this.root.querySelector<T>(`#${id}`);
    if (!found) throw new Error(`Missing #${id}`);
    return found;
  }
  private get search() { return this.el<HTMLInputElement>('ctSearch'); }
  private get dock() { return this.el<HTMLFormElement>('ctDock'); }
  private get name() { return this.el<HTMLInputElement>('ctName'); }
  private get phone() { return this.el<HTMLInputElement>('ctPhone'); }
  private get code() { return this.el<HTMLInputElement>('ctCode'); }
  private get go() { return this.el<HTMLButtonElement>('ctGo'); }
  private get current() { return this.book.contacts.find(c => c.id === this.currentId); }
  private hasDetails(): boolean { return nameKey(this.name.value) !== '' && contactPhone(this.phone.value) !== ''; }

  private bind(): void {
    this.search.addEventListener('input', () => { this.marked = 0; this.showList(); });
    this.search.addEventListener('keydown', e => this.onSearchKey(e));
    this.el('ctList').addEventListener('click', e => {
      const button = e.target instanceof Element ? e.target.closest<HTMLElement>('button') : null;
      if (!button) return;
      const { contact } = button.dataset;
      if (!contact && this.mode === 'new' && !this.search.value.trim()) this.close();
      else if (!contact) this.open('new', '', this.search.value.trim());
      else if (contact === this.currentId && this.mode === 'pick') this.close();
      else this.open('pick', contact);
    });
    for (const input of [this.name, this.phone, this.code]) {
      input.addEventListener('input', () => this.onInput());
      input.addEventListener('paste', e => {
        e.preventDefault();
        this.paste(input, e.clipboardData?.getData('text') ?? '');
      });
    }
    this.root.querySelectorAll<HTMLElement>('[data-paste]').forEach(button => button.addEventListener('click', () => { void this.pasteInto(button.dataset.paste ?? ''); }));
    this.el('ctEdit').addEventListener('click', () => {
      this.mode = 'edit';
      this.showDock();
      this.phone.focus();
    });
    this.el('ctClose').addEventListener('click', () => { this.close(); });
    this.el('ctRemove').addEventListener('click', () => { void this.remove(); });
    this.dock.addEventListener('submit', e => {
      e.preventDefault();
      if (!this.go.disabled) void this.finish();
    });
  }

  private open(mode: Mode, id = '', typed = ''): void {
    if (this.sent && this.sent === this.deps.getCode()) this.deps.setCode('');
    this.code.value = this.deps.getCode();
    this.mode = mode;
    this.currentId = id;
    this.search.value = '';
    this.marked = 0;
    this.dock.hidden = false;
    const isNumber = contactPhone(typed) !== '';
    this.name.value = this.current?.name ?? (isNumber ? '' : typed);
    this.phone.value = this.current?.phone ?? (isNumber ? typed : '');
    this.showDock();
    this.showList();
    this.root.querySelector('.sel')?.scrollIntoView?.({ block: 'nearest' });
    (mode === 'pick' ? this.code : this.name.value ? this.phone : this.name).focus();
  }

  private showDock(): void {
    const { mode, current } = this;
    const part = (input: HTMLElement, on: boolean) => { input.closest<HTMLElement>('.ct-box')?.toggleAttribute('hidden', !on); };
    part(this.name, mode !== 'pick');
    part(this.phone, mode !== 'pick');
    part(this.code, mode !== 'edit');
    this.el('ctTitle').textContent = mode === 'new' ? 'New contact' : mode === 'edit' ? `Edit ${current?.name ?? ''}` : current?.name ?? '';
    this.el('ctNumber').textContent = mode === 'pick' ? current?.phone ?? '' : '';
    this.el('ctEdit').hidden = mode !== 'pick';
    this.el('ctRemove').hidden = mode !== 'edit';
    this.showButton();
    // Messages sit right above the panel.
    document.body.style.setProperty('--dock', `${this.dock.hidden ? 0 : this.dock.offsetHeight}px`);
    document.body.classList.toggle('dock-open', !this.dock.hidden);
  }

  private showButton(copied = false): void {
    clearTimeout(this.copiedTimer);
    this.go.classList.toggle('done', copied);
    this.el('ctGoText').textContent = copied ? 'Copied' : this.mode === 'edit' ? 'Save' : this.mode === 'new' ? 'Save & Copy' : 'Copy Text';
    this.go.disabled = !this.hasDetails() || (this.mode !== 'edit' && !isCode(this.code.value.trim().toUpperCase()));
    if (copied) this.copiedTimer = setTimeout(() => this.showButton(), 1500);
  }

  private showList(): void {
    const query = this.search.value.trim();
    const circle = (c: Contact) => {
      const text = initials(c.name);
      return `<span class="ct-av${text.length > 3 ? ' long' : ''}" style="--h:${c.hue}" aria-hidden="true">${escapeHtml(text)}</span>`;
    };
    const sel = (on: boolean) => (on ? ' sel' : '');
    const row = (c: Contact, i: number) => `<button type="button" class="${query && i === this.marked ? 'cur' : ''}${sel(c.id === this.currentId)}" data-contact="${escapeHtml(c.id)}">${circle(c)}<span class="ct-text"><b>${escapeHtml(c.name)}</b><small>${escapeHtml(c.phone)}</small></span></button>`;
    const plus = `<span class="ct-plus">${renderIcon('Plus', { size: 18 })}</span>`;
    const list = this.el('ctList');
    if (query) {
      const found = findContacts(this.book, query);
      this.marked = Math.max(0, Math.min(this.marked, found.length - 1));
      list.innerHTML = `<div class="ct-rows">${found.map(row).join('') || `<button type="button" class="ct-new">${plus}<b>Add ${escapeHtml(query)}</b></button>`}</div>`;
      return;
    }
    const first = this.book.contacts.length === 0;
    this.root.classList.toggle('first', first);
    if (first) {
      list.innerHTML = `<div class="ct-empty"><span class="ct-plus">${renderIcon('Users', { size: 26 })}</span><b>No contacts yet</b><small></small><button type="button">New contact</button></div>`;
      const about = list.querySelector('small');
      if (about) about.textContent = this.deps.about();
      return;
    }
    const others = otherContacts(this.book);
    const adding = this.mode === 'new' && !this.dock.hidden;
    list.innerHTML = `<div class="ct-rows">${topContacts(this.book).map(row).join('')}<button type="button" class="ct-new${sel(adding)}">${plus}<b>New contact</b></button></div>${
      others.length ? `<h3>Others</h3><div class="ct-rows">${others.map(row).join('')}</div>` : ''}`;
  }

  private onSearchKey(e: KeyboardEvent): void {
    const query = this.search.value.trim();
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      this.marked += e.key === 'ArrowDown' ? 1 : -1;
      this.showList();
      this.root.querySelector('.cur')?.scrollIntoView?.({ block: 'nearest' });
    } else if (e.key === 'Enter' && query && !e.ctrlKey && !e.metaKey) {
      const found = findContacts(this.book, query)[this.marked];
      if (found) this.open('pick', found.id);
      else this.open('new', '', query);
    } else return;
    e.preventDefault();
  }

  private onInput(): void {
    this.deps.setCode(this.code.value.trim().toUpperCase());
    this.showButton();
  }

  private async pasteInto(id: string): Promise<void> {
    const input = this.el<HTMLInputElement>(id);
    input.focus();
    try {
      this.paste(input, await navigator.clipboard.readText());
    } catch {
      this.deps.say('Press Ctrl+V to paste');
    }
  }

  private paste(input: HTMLInputElement, raw: string): void {
    const text = raw.trim().replace(/\s+/g, ' ');
    if (!text) return this.deps.say('Nothing to paste');
    if (input === this.code) {
      if (!this.takeCode(text)) return;
    } else {
      if (input === this.phone && !contactPhone(text)) return this.deps.say('Not a phone number');
      if (input === this.name && !nameKey(text)) return this.deps.say('Not a name');
      input.value = input === this.phone ? contactPhone(text) : text.slice(0, 60);
      this.onInput();
    }
    const empty = [this.name, this.phone, this.code].find(x => !x.closest('[hidden]') && !x.value);
    (empty ?? input).focus();
  }

  /** Changes the newest saved list, so that a second notepad window never undoes what was added here. */
  private async change(edit: (book: ContactBook) => void): Promise<void> {
    this.book = await this.deps.load();
    edit(this.book);
    await this.deps.save(this.book);
  }

  private async finish(replace = false): Promise<void> {
    const name = this.name.value.trim(), phone = contactPhone(this.phone.value);
    const code = this.code.value.trim().toUpperCase();
    if (this.mode === 'edit') {
      if (sameName(this.book, name, this.currentId)) return this.deps.say(`${name} is already saved`);
      await this.change(book => Object.assign(book.contacts.find(c => c.id === this.currentId) ?? {}, { name, phone }));
      this.mode = 'pick';
      this.showDock();
      this.showList();
      this.code.focus();
      return this.deps.say('Saved');
    }
    const known = this.mode === 'new' ? sameName(this.book, name) : this.current;
    // Never swap a saved number without the agent knowing.
    if (known && !samePhone(known.phone, phone) && !replace) {
      return this.deps.say(`Saved with ${known.phone}`, { label: 'Replace', run: () => {
        // Only while this same contact is still being added.
        if (this.mode === 'new' && this.name.value.trim() === name) void this.finish(true);
      } });
    }
    const contact = { ...(known ?? { id: '', hue: 0, uses: 0 }), name: known?.name ?? name, phone: replace || !known ? phone : known.phone };
    const copied = await this.deps.copy(contact, code);
    await this.change(book => {
      const saved = sameName(book, contact.name) ?? addContact(book, contact.name, contact.phone);
      if (replace) saved.phone = phone;
      if (copied) saved.uses++;
      this.currentId = saved.id;
    });
    const isNew = this.mode === 'new';
    this.mode = 'pick';
    if (copied) this.sent = code;
    this.name.value = this.current?.name ?? '';
    this.phone.value = this.current?.phone ?? '';
    this.showDock();
    this.showList();
    if (copied) this.showButton(true);
    else this.deps.say(isNew ? 'Saved, but could not copy. Press Copy Text.' : 'Could not copy. Try again.');
  }

  private async remove(): Promise<void> {
    const { current } = this;
    if (!current) return;
    const at = this.book.contacts.indexOf(current), top = [...this.book.top];
    await this.change(book => removeContact(book, current.id));
    this.close();
    this.deps.say(`${current.name} removed`, {
      label: 'Undo',
      run: () => {
        void this.change(book => {
          if (sameName(book, current.name)) return;
          book.contacts.splice(at, 0, current);
          book.top = top.filter(id => book.contacts.some(c => c.id === id));
        }).then(() => this.showList());
      }
    });
  }
}
