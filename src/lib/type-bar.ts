import { renderIcon } from './icons.js';
import { findTypes, type Findable } from './type-search.js';
import { escapeHtml } from './utils.js';

/** How the ready-made types are offered: the ones in the bar, and all of them in groups. */
export interface TypeMenu {
  tabs: string[];
  /** `name` is short enough for half a row. `words` are other words to find it by. */
  groups: { id: string; name: string; words?: string }[][];
}
interface NamedType { id: string; name: string }
type MenuType = Findable;

/** The menu for the types there are now. Types the user made come last, and renamed ones keep the user's name. */
export function menuFor(types: NamedType[], menu: TypeMenu, defaults: NamedType[]): { tabs: MenuType[]; groups: MenuType[][] } {
  const isListed = new Set(menu.groups.flat().map(t => t.id));
  const groups = menu.groups.map(group => group.flatMap((t): MenuType[] => {
    const now = types.find(x => x.id === t.id);
    if (!now) return [];
    const isRenamed = defaults.find(d => d.id === t.id)?.name !== now.name;
    return [{ id: t.id, short: isRenamed ? now.name : t.name, name: now.name, words: t.words }];
  }));
  groups.push(types.filter(t => !isListed.has(t.id)).map(t => ({ id: t.id, short: t.name, name: t.name })));
  const all = groups.flat();
  const main = menu.tabs.flatMap(id => all.find(t => t.id === id) ?? []);
  // The bar always has two types, also when one of its own was deleted.
  const tabs = [...main, ...all.filter(t => !main.includes(t))].slice(0, 2);
  return { tabs, groups: groups.filter(g => g.length > 0) };
}

export interface TypeBarDeps {
  /** Where the list is shown. It has to be positioned, and to contain the bar at its top. */
  root: HTMLElement;
  title: HTMLElement;
  menu: TypeMenu;
  defaults: NamedType[];
  /** How often each type was used, by id. */
  uses: () => Record<string, number>;
  onPick: (id: string) => void;
}

function part<T extends Element>(root: Element, selector: string, kind: new () => T): T {
  const found = root.querySelector(selector);
  if (!(found instanceof kind)) throw new Error(`Missing ${selector}`);
  return found;
}
const closest = (e: Event, selector: string): Element | null => (e.target instanceof Element ? e.target.closest(selector) : null);
const typeIn = (e: Element | null): string | undefined => (e instanceof HTMLElement ? e.dataset.type : undefined);

/** The two main vetting types and More, which opens a list of all types with a search. */
export class TypeBar {
  private readonly sheet = document.createElement('div');
  private readonly veil = document.createElement('div');
  private more = document.createElement('button');
  private readonly input: HTMLInputElement;
  private readonly list: HTMLElement;
  private readonly none: HTMLElement;
  private types: MenuType[] = [];
  private current = '';
  private names = '';
  private hit: HTMLElement | undefined;

  constructor(private readonly bar: HTMLElement, private readonly deps: TypeBarDeps) {
    this.sheet.className = 'type-sheet';
    this.sheet.id = 'typeSheet';
    this.sheet.inert = true;
    this.sheet.innerHTML = `<div class="type-find">${renderIcon('Search', { size: 14 })}<input type="text" role="combobox" placeholder="Search" aria-label="Search vetting types" aria-expanded="true" aria-controls="typeList" aria-autocomplete="list" autocomplete="off" spellcheck="false"><span class="type-none" role="status"></span></div><div id="typeList" role="listbox" aria-label="Vetting types"></div>`;
    this.veil.className = 'type-veil';
    deps.root.append(this.sheet, this.veil);
    this.input = part(this.sheet, 'input', HTMLInputElement);
    this.list = part(this.sheet, '[role="listbox"]', HTMLElement);
    this.none = part(this.sheet, '.type-none', HTMLElement);

    bar.onclick = e => {
      const button = closest(e, 'button');
      const id = typeIn(button);
      if (button === this.more) {
        if (this.isOpen) this.close();
        else this.open();
      } else if (id) this.pick(id);
    };
    // The search field keeps the focus, so that the press itself does not close the list.
    bar.onpointerdown = e => { if (this.isOpen) e.preventDefault(); };
    bar.onmousedown = e => { if (this.isOpen) e.preventDefault(); };
    this.sheet.onmousedown = e => { if (e.target !== this.input) e.preventDefault(); };
    this.sheet.onclick = e => {
      const id = typeIn(closest(e, '[role="option"]'));
      if (id) this.pick(id);
    };
    this.veil.onclick = () => this.close();
    this.input.oninput = () => this.search();
    this.input.onkeydown = e => this.onKey(e);
    this.input.onblur = () => {
      // Another window took the focus: the list stays for when the agent comes back.
      if (document.hasFocus()) this.close();
    };
  }

  get isOpen(): boolean { return this.sheet.classList.contains('open'); }

  /** Shows the types there are now, and which one is open. */
  show(types: NamedType[], current: string): void {
    const { tabs, groups } = menuFor(types, this.deps.menu, this.deps.defaults);
    this.types = groups.flat();
    this.current = current;
    const at = tabs.findIndex(t => t.id === current);
    const names = tabs.map(t => `<button type="button" data-type="${escapeHtml(t.id)}" title="${escapeHtml(t.name)}">${escapeHtml(t.short)}</button>`).join('');
    // Built again only for other types, so that the thumb slides and the focus stays.
    if (this.names !== names) {
      this.names = names;
      this.bar.innerHTML = `${names}<button type="button" class="type-more" title="All vetting types (Ctrl+K)" aria-haspopup="listbox" aria-expanded="false" aria-controls="typeSheet"><span>More</span>${renderIcon('ChevronDown', { size: 10 })}</button>`;
      this.more = part(this.bar, '.type-more', HTMLButtonElement);
    }
    this.bar.style.setProperty('--parts', String(tabs.length + 1));
    this.bar.style.setProperty('--at', String(at < 0 ? tabs.length : at));
    for (const button of this.bar.querySelectorAll<HTMLElement>('[data-type]')) button.setAttribute('aria-pressed', String(button.dataset.type === current));
    this.more.classList.toggle('on', at < 0);
    this.list.innerHTML = groups.map(group => `<div class="type-pairs" role="group">${group.map(t =>
      `<div role="option" id="type_${escapeHtml(t.id)}" data-type="${escapeHtml(t.id)}" title="${escapeHtml(t.name)}" aria-selected="${t.id === current}"><span>${escapeHtml(t.short)}</span>${renderIcon('Check', { size: 13 })}</div>`
    ).join('')}</div>`).join('');
    this.deps.title.textContent = types.find(t => t.id === current)?.name ?? '';
  }

  open(): void {
    this.sheet.inert = false;
    this.sheet.classList.add('open');
    this.deps.root.classList.add('types-open');
    this.more.setAttribute('aria-expanded', 'true');
    this.input.value = '';
    this.search();
    this.sheet.scrollTop = 0;
    this.input.focus({ preventScroll: true });
  }

  close(): void {
    if (!this.isOpen) return;
    this.sheet.classList.remove('open');
    this.deps.root.classList.remove('types-open');
    this.more.setAttribute('aria-expanded', 'false');
    this.sheet.inert = true;
  }

  private pick(id: string): void {
    const isOther = id !== this.current;
    this.close();
    if (isOther) this.deps.onPick(id);
  }

  private options(): HTMLElement[] { return [...this.sheet.querySelectorAll<HTMLElement>('[role="option"]')]; }

  /** Nothing moves while searching: what does not match fades where it is. */
  private search(): void {
    const query = this.input.value.trim();
    const uses = this.deps.uses();
    const found = query ? findTypes(query, this.types.map(t => ({ ...t, uses: uses[t.id] }))) : this.types.map(t => t.id);
    const options = this.options();
    for (const o of options) {
      const isOff = !found.includes(o.dataset.type ?? '');
      o.classList.toggle('off', isOff);
      o.setAttribute('aria-disabled', String(isOff));
    }
    this.none.textContent = found.length ? '' : 'No match';
    this.mark(query ? options.find(o => o.dataset.type === found[0]) : undefined);
  }

  private mark(option: HTMLElement | undefined): void {
    this.hit?.classList.remove('hit');
    this.hit = option;
    option?.classList.add('hit');
    option?.scrollIntoView({ block: 'nearest' });
    if (option) this.input.setAttribute('aria-activedescendant', option.id);
    else this.input.removeAttribute('aria-activedescendant');
  }

  private onKey(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      this.close();
      this.more.focus();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      if (this.hit?.dataset.type) this.pick(this.hit.dataset.type);
      return;
    }
    // Two columns, until a search leaves only some of them.
    const isAll = this.input.value.trim() === '';
    const steps: Record<string, number> = { ArrowDown: isAll ? 2 : 1, ArrowUp: isAll ? -2 : -1, ...(this.input.value ? {} : { ArrowRight: 1, ArrowLeft: -1 }) };
    const step = steps[e.key];
    const list = this.options().filter(o => !o.classList.contains('off'));
    if (!step || list.length === 0) return;
    e.preventDefault();
    const at = this.hit ? list.indexOf(this.hit) : -1;
    this.mark(list[at < 0 ? 0 : Math.min(Math.max(at + step, 0), list.length - 1)]);
  }
}
