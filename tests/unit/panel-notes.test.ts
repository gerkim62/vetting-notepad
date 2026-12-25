import { readFileSync } from 'node:fs';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

interface Saved { id: string; title: string; text: string }
const store: Record<string, unknown> = {
  'vpad.notes': [
    { id: 'a', title: 'Paybill callbacks', text: 'Call after 2 PM\nDemo Shop: reversal', html: '<p>Call after 2 PM</p><p>Demo Shop: reversal</p>', updatedAt: 1000 },
    { id: 'b', title: 'Untitled Note', text: 'Shift handover\nAsk about swap', html: '<p>Shift handover</p><p>Ask about swap</p>', updatedAt: 1000 },
    { id: 'c', title: 'Swap steps', text: 'One', html: '<p>One</p>', updatedAt: 1000 }
  ],
  'vpad.active_note': 'a'
};
const start = structuredClone(store);
let failSave = false;
const el = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const box = () => el<HTMLInputElement>('.nb-box input');
const rows = () => [...document.querySelectorAll<HTMLElement>('.nb-row')];
const names = () => rows().map(r => r.querySelector('b')?.textContent ?? r.querySelector('button')?.textContent);
const row = (name: string) => rows().find(r => r.querySelector('b')?.textContent === name)!;
const act = (name: string, what: string) => row(name).querySelector<HTMLElement>(`[data-act="${what}"]`)!.click();
const saved = () => store['vpad.notes'] as Saved[];
const message = () => document.querySelector('#msgLine .msg-text')?.textContent ?? '';
const text = () => el('#noteQuillMount .ql-editor');
const key = (target: Element, name: string, over = {}) => target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...over }));
const open = () => el('.nb-box').click();
function search(words: string) {
  box().focus();
  box().value = words;
  box().dispatchEvent(new Event('input', { bubbles: true }));
}
function renameTo(name: string, end: 'Enter' | 'Escape' | '') {
  const input = el<HTMLInputElement>('.nb-row > input');
  input.value = name;
  if (end) key(input, end);
}
async function write(html: string) {
  text().innerHTML = html;
  await new Promise(r => setTimeout(r, 0));
}

beforeAll(async () => {
  document.body.innerHTML = new DOMParser().parseFromString(readFileSync('src/panel.html', 'utf8'), 'text/html').body.innerHTML;
  Element.prototype.scrollIntoView ??= () => {};
  Range.prototype.getBoundingClientRect ??= () => ({ top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 }) as DOMRect;
  window.matchMedia ??= vi.fn(() => ({ matches: false, addEventListener: vi.fn(), addListener: vi.fn() })) as never;
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
  Object.assign(chrome.runtime, { id: 'me', onMessage: { addListener: vi.fn() } });
  Object.assign(chrome.storage.local, {
    get: async (keys: string | string[]) => structuredClone(Object.fromEntries([keys].flat().filter(k => k in store).map(k => [k, store[k]]))),
    set: async (o: object) => { if (failSave && 'vpad.notes' in o) throw new Error('full'); Object.assign(store, structuredClone(o)); }
  });
  await import('../../src/panel.js');
  await vi.waitFor(() => expect(document.querySelector('.nb-box')).toBeTruthy(), { timeout: 5000 });
  el('#quickBook').click();
}, 30000);

beforeEach(() => { document.querySelector<HTMLElement>('#msgLine .msg-close')?.click(); });

describe('the Notes page', () => {
  it('shows the saved notes under their own names, without changing them', async () => {
    expect([box().value, text().textContent]).toEqual(['Paybill callbacks', 'Call after 2 PMDemo Shop: reversal']);
    open();
    expect(names()).toEqual(['Paybill callbacks', 'Shift handover', 'Swap steps']);
    expect(row('Shift handover').querySelector('small')!.textContent).toBe('Ask about swap');
    row('Swap steps').querySelector('button')!.click();
    expect([box().value, text().textContent, el('.nb-list').hidden]).toEqual(['Swap steps', 'One', true]);
    await new Promise(r => setTimeout(r, 250));
    const old = start['vpad.notes'] as object[];
    expect(store['vpad.notes']).toEqual([old[0], { ...old[1], title: '' }, old[2]]);
  });

  it('searches names and text, and opens the vet box with Ctrl+K only on the main screen', () => {
    key(document.body, 'k', { ctrlKey: true });
    expect([document.activeElement === box(), el('.nb-list').hidden]).toEqual([true, false]);
    search('swap');
    expect(names()).toEqual(['Swap steps', 'Shift handover', '+ Create “swap”']);
    expect(row('Shift handover').querySelector('mark')!.textContent).toBe('swap');
    key(box(), 'ArrowDown');
    key(box(), 'Enter');
    expect([box().value, text().textContent]).toEqual(['Shift handover', 'Shift handoverAsk about swap']);
    search('zzz');
    key(box(), 'Escape');
    expect([box().value, el('.nb-list').hidden, el('#notesView').style.display]).toEqual(['Shift handover', true, 'flex']);
    el('#btnBackNotes').click();
    key(document.body, 'k', { ctrlKey: true });
    expect([el('#typeSheet').classList.contains('open'), document.activeElement === el('#typeSheet input')]).toEqual([true, true]);
    el('#quickBook').click();
  });

  it('leaves no highlighted name behind when the arrow closes the list', () => {
    const arrow = el('.nb-box button');
    arrow.click();
    expect([el('.nb-list').hidden, document.activeElement === box()]).toEqual([false, true]);
    arrow.click();
    expect([el('.nb-list').hidden, document.activeElement === box()]).toEqual([true, false]);
  });

  it('follows the first line while a note has no name of its own', async () => {
    await write('<p>New first line</p>');
    expect(box().value).toBe('New first line');
    expect(el('#noteEdited').textContent).toMatch(/^Edited today, /);
  });

  it('renames in the row: Enter saves, Esc does not, no change stays automatic, empty is automatic again', async () => {
    open();
    act('New first line', 'rename');
    renameTo('New first line', 'Enter');
    expect(saved().find(n => n.id === 'b')!.title).toBe('');
    act('New first line', 'rename');
    renameTo('Other', 'Escape');
    expect(names()).toContain('New first line');
    act('New first line', 'rename');
    renameTo('Handover', 'Enter');
    expect([box().value, names()[1]]).toEqual(['Handover', 'Handover']);
    act('Handover', 'rename');
    renameTo('  ', 'Enter');
    expect(box().value).toBe('New first line');
  });

  it('saves a rename when another pencil or anything else is clicked', () => {
    act('Paybill callbacks', 'rename');
    renameTo('Callbacks', '');
    act('Swap steps', 'rename');
    expect(names()).toContain('Callbacks');
    renameTo('Steps', '');
    text().dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(el('.nb-list').hidden).toBe(true);
    open();
    expect(names()).toEqual(['Callbacks', 'New first line', 'Steps']);
  });

  it('deletes a note, and Undo puts it back in its place', () => {
    act('New first line', 'remove');
    expect([names(), message(), box().value]).toEqual([['Callbacks', 'Steps'], 'New first line deleted', 'Steps']);
    el('#msgLine .msg-act').click();
    open();
    expect([names(), box().value]).toEqual([['Callbacks', 'New first line', 'Steps'], 'New first line']);
  });

  it('starts an empty note, but never a second one', () => {
    el('#btnNewNote').click();
    expect([box().value, el('#noteEdited').textContent, el<HTMLButtonElement>('#btnCopyNote').disabled]).toEqual(['Untitled note', 'Not edited yet', true]);
    open();
    row('Steps').querySelector('button')!.click();
    el('#btnNewNote').click();
    open();
    expect(names()).toEqual(['Untitled note', 'Callbacks', 'New first line', 'Steps']);
  });

  it('creates a note with the name that was typed', () => {
    search('Till <b>');
    key(box(), 'Enter');
    expect([box().value, text().textContent]).toEqual(['Till <b>', '']);
    open();
    expect(names()[0]).toBe('Till <b>');
  });

  it('copies with real line breaks, and says so on the button only when it worked', async () => {
    let plain = '';
    const clip = (writeText: (t: string) => Promise<void>) => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText, readText: async () => '' } });
    await write('<p>A</p><p>B</p>');
    clip(async t => { plain = t; });
    el('#btnCopyNote').click();
    await vi.waitFor(() => expect(el('#btnCopyNote').textContent).toBe('Copied'));
    expect([plain, message()]).toEqual(['A\nB', '']);
    await write('<p>A</p>');
    clip(async () => { throw new Error('no'); });
    el('#btnCopyNote').click();
    await vi.waitFor(() => expect(message()).toMatch(/^Could not copy/));
    expect(el('#btnCopyNote').textContent).toBe('Copy');
  });

  it('says so when saving fails, until it works again', async () => {
    failSave = true;
    await write('<p>Lost?</p>');
    await vi.waitFor(() => expect(message()).toMatch(/^Notes could not be saved/));
    failSave = false;
    await write('<p>Kept</p>');
    await vi.waitFor(() => expect(message()).toBe(''));
    expect(saved()[0]!.text).toBe('Kept');
  });
});
