import { readFileSync } from 'node:fs';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const KEY = 'vpad.stats';
let store: Record<string, unknown> = {}, copied: string[] = [], failSave = false, canCopy = true;
const input = (id: string) => document.querySelector<HTMLInputElement>(`#inp_${id}`)!;
const click = (id: string) => document.getElementById(id)!.click();
const settle = () => new Promise(r => setTimeout(r, 40));
const counts = () => Object.assign({}, ...Object.values((store[KEY] ?? {}) as Record<string, { counts: object }>).map(d => d.counts)) as Record<string, number>;
const vets = () => Object.entries(counts()).find(([k]) => k.startsWith('vet/'))?.[1];
function answer(id: string, text: string) {
  input(id).value = text;
  input(id).dispatchEvent(new Event('input', { bubbles: true }));
}
const copy = async () => { click('btnCopy'); await settle(); };

beforeAll(async () => {
  document.body.innerHTML = new DOMParser().parseFromString(readFileSync('src/panel.html', 'utf8'), 'text/html').body.innerHTML;
  Element.prototype.scrollIntoView ??= () => {};
  window.matchMedia ??= vi.fn(() => ({ matches: false, addEventListener: vi.fn(), addListener: vi.fn() })) as never;
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
  Object.assign(chrome.runtime, { id: 'me', onMessage: { addListener: vi.fn() } });
  Object.assign(chrome.storage.local, {
    get: async (keys: string | string[]) => structuredClone(Object.fromEntries([keys].flat().filter(k => k in store).map(k => [k, store[k]]))),
    set: async (o: object) => { if (KEY in o && failSave) throw new Error('full'); Object.assign(store, structuredClone(o)); }
  });
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true, value: { readText: async () => '', writeText: async (x: string) => { if (!canCopy) throw new Error('no'); copied.push(x); } }
  });
  await import('../../src/panel.js');
  await vi.waitFor(() => expect(input('sw_name')).toBeTruthy(), { timeout: 5000 });
  await settle();
}, 30000);

beforeEach(async () => {
  click('btnClear');
  await settle();
  store = {}; copied = []; failSave = false; canCopy = true;
});
afterEach(() => { failSave = false; canCopy = true; });

describe('My stats in the notepad', () => {
  it('counts a vet once until Clear, and saves nothing that was typed', async () => {
    answer('sw_name', 'JANE DOE');
    answer('sw_idnum', '01234567');
    await copy();
    await copy();
    expect(copied).toHaveLength(2);
    expect(vets()).toBe(1);
    expect(counts()['feature/copy/used']).toBe(2);
    expect(JSON.stringify(store[KEY])).not.toMatch(/JANE|DOE|01234567/i);
    click('btnClear');
    answer('sw_name', 'ANN DOE');
    await copy();
    expect(vets()).toBe(2);
  });

  it('keeps only how a vet ended last', async () => {
    answer('sw_name', 'JANE DOE');
    const fail = () => document.querySelector<HTMLElement>('[data-status-btn][data-id="sw_name"]')!.click();
    fail();
    await copy();
    expect(counts()['result/all/failed']).toBe(1);
    fail();
    await copy();
    expect(counts()['result/all/failed']).toBeUndefined();
  });

  it('still copies when the count cannot be saved', async () => {
    failSave = true;
    answer('sw_name', 'JANE DOE');
    await copy();
    expect(copied).toHaveLength(1);
    expect(copied[0]).toContain('JANE DOE');
    expect(store[KEY]).toBeUndefined();
  });

  it('counts nothing when the copy failed', async () => {
    canCopy = false;
    document.execCommand = () => false;
    answer('sw_name', 'JANE DOE');
    await copy();
    expect(counts()).toEqual({});
  });

  it('opens from the menu and closes with Esc', async () => {
    const page = document.getElementById('statsView')!;
    click('menuItemStats');
    await settle();
    expect(page.hidden).toBe(false);
    expect(page.textContent).toContain('No stats yet.');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(page.hidden).toBe(true);
  });
});

describe('Callpad and Notes', () => {
  const pad = () => document.getElementById('callPadPopover')!.style.display !== 'none';
  const notes = () => document.getElementById('notesView')!.style.display !== 'none';
  const box = () => document.querySelector<HTMLTextAreaElement>('.callpad-sheet textarea')!;

  it('opens Notes from the floating button, and closes them there, with Back or with Esc', () => {
    const shown = () => document.getElementById('quickBook')!.getAttribute('aria-pressed') === 'true';
    for (const leave of [() => click('quickBook'), () => click('btnBackNotes'), () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    }]) {
      click('quickBook');
      expect([notes(), shown()]).toEqual([true, true]);
      leave();
      expect([notes(), shown()]).toEqual([false, false]);
    }
  });

  it('closes the Callpad with its button', () => {
    click('quickPad');
    expect(pad()).toBe(true);
    click('callpadBtnClose');
    expect(pad()).toBe(false);
  });

  it('empties the pads on Clear when that is on, and Undo brings them back', () => {
    click('menuItemSettings');
    const option = document.querySelector<HTMLInputElement>('#chkClearCallpadOnClear')!;
    option.checked = true;
    option.dispatchEvent(new Event('change'));
    box().value = 'keep me';
    box().dispatchEvent(new Event('input', { bubbles: true }));
    answer('sw_name', 'JANE DOE');
    click('btnClear');
    expect(box().value).toBe('');
    [...document.querySelectorAll<HTMLElement>('#msgLine button')].find(b => b.textContent === 'Undo')!.click();
    expect(box().value).toBe('keep me');
    option.checked = false;
    option.dispatchEvent(new Event('change'));
  });
});
