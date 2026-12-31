import { readFileSync } from 'node:fs';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { V360_LINK, V360_UNDO, readView360 } from '../../src/lib/view360.js';
import { V360_CALLER } from '../../src/lib/caller.js';
import { view360Page, type PageOptions } from './view360-page.js';

const KEY = 'vpad.stats';
let listener: (m: unknown, s: object, r: () => void) => void;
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
  Object.assign(chrome.runtime, { id: 'me', onMessage: { addListener: (l: typeof listener) => { listener = l; } } });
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

describe('how a vet went', () => {
  const only = (group: string) => Object.fromEntries(Object.entries(counts()).filter(([k]) => k.startsWith(`${group}/`)));
  const undo = () => document.querySelector<HTMLElement>('.msg-act')!.click();
  const leave = (id: string) => { input(id).dispatchEvent(new Event('blur')); };

  it('counts how each field was filled, what was changed and what was answered early', async () => {
    answer('sw_storo', '500');
    leave('sw_storo');
    answer('sw_idnum', '01234567');
    leave('sw_idnum');
    answer('sw_idnum', '01234568');
    input('sw_name').value = 'JANE DOE';
    input('sw_name').dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertFromPaste' }));
    await copy();
    expect(only('field')).toEqual({
      'field/swap.sw_storo/typed': 1, 'field/swap.sw_storo/early': 1, 'field/swap.sw_idnum/typed': 1, 'field/swap.sw_idnum/changed': 1,
      'field/swap.sw_idnum/early': 1, 'field/swap.sw_idnum/late': 1, 'field/swap.sw_name/pasted': 1, 'field/swap.sw_name/late': 1, 'field/swap.sw_msisdn/blank': 1
    });
    expect({ ...only('trace'), ...only('effort'), ...only('time'), ...only('ui') }).toEqual({
      'trace/swap/vets': 1, 'trace/swap/clickVets': 1, 'effort/typed1to2/vets': 1, 'time/swap/under1': 1, 'ui/3/vets': 1
    });
    expect(Object.values(only('end'))).toEqual([1]);
    expect(JSON.stringify(store[KEY])).not.toMatch(/JANE|0123456|500/);
  });

  it('counts a copy after a change once, and what came first after the copy', async () => {
    answer('sw_name', 'JANE DOE');
    await copy();
    await copy();
    expect(counts()['trace/swap/recopied']).toBeUndefined();
    for (const name of ['JANE ANN DOE', 'JANE LEE DOE']) { answer('sw_name', name); await copy(); }
    expect(only('trace')).toEqual({ 'trace/swap/vets': 1, 'trace/swap/clickVets': 1, 'trace/swap/recopied': 1 });
    expect(only('effort')).toEqual({ 'effort/typed1to2/vets': 1, 'effort/typed1to2/recopied': 1 });
    expect(only('next')).toEqual({ 'next/swap/edit': 1 });
  });

  it('counts a form that is cleared without copying, and Undo takes that back', async () => {
    answer('sw_name', 'JANE DOE');
    click('btnClear');
    await settle();
    expect({ ...only('trace'), ...only('before') }).toEqual({ 'trace/swap/cleared': 1, 'before/swap/other': 1 });
    undo();
    await settle();
    expect({ ...only('trace'), ...only('before') }).toEqual({});
    expect(only('undo')).toEqual({ 'undo/clear/used': 1 });
    await copy();
    expect(only('field')).toEqual({ 'field/swap.sw_name/typed': 1, 'field/swap.sw_msisdn/blank': 1 });
    click('btnClear');
    await settle();
    expect(only('trace')).toEqual({ 'trace/swap/vets': 1, 'trace/swap/clickVets': 1 });
    expect(only('next')).toEqual({ 'next/swap/clear': 1 });
  });

  it('says what came last before a form was cleared without copying', async () => {
    answer('sw_name', 'JANE DOE');
    document.querySelector<HTMLElement>('#quickNow button')!.click();
    await settle();
    expect(copied).toEqual(['Reversal initiated, 2h SLA. DIY sent, educated on Hakikisha']);
    expect(counts()).toMatchObject({ 'note/reversal_initiated_2h/copied': 1, 'feature/beside/used': 1 });
    click('btnClear');
    await settle();
    expect(only('before')).toEqual({ 'before/swap/note': 1 });
    answer('sw_name', 'ANN DOE');
    click('btnClear');
    await settle();
    expect(only('before')).toEqual({ 'before/swap/note': 1, 'before/swap/other': 1 });
  });

  it('tells an answer that View 360 failed from one that the agent failed', async () => {
    send();
    answer('sw_yob', '1901');
    document.querySelector<HTMLElement>('[data-status-btn][data-id="sw_name"]')!.click();
    await copy();
    expect(only('field')).toMatchObject({ 'field/swap.sw_yob/failed': 1, 'field/swap.sw_yob/failed360': 1, 'field/swap.sw_name/failed': 1 });
    expect(only('field')).not.toHaveProperty(['field/swap.sw_name/failed360']);
  });

  const from360 = (m: object) => { listener(m, { id: 'me', url: 'https://www.view360.safaricom.co.ke/account-overview', tab: { id: 7 } }, () => {}); };
  const send = (o?: PageOptions) => {
    const doc = document.implementation.createHTMLDocument();
    doc.body.innerHTML = view360Page(o);
    from360({ type: V360_LINK, snapshot: readView360(doc) });
  };

  it('counts what View 360 filled, and work that is lost to another customer until Undo', async () => {
    send();
    answer('sw_storo', '500');
    send({ msisdn: '722222222', middle: 'ANN', id: '7654321' });
    await settle();
    expect(only('trace')).toEqual({ 'trace/swap/clearedNewCall': 1 });
    from360({ type: V360_UNDO });
    await settle();
    expect(only('trace')).toEqual({});
    expect(only('undo')).toEqual({ 'undo/send/used': 1 });
    answer('sw_name', 'JANE DOE');
    await copy();
    expect(only('field')).toMatchObject({
      'field/swap.sw_name/from360': 1, 'field/swap.sw_name/changed': 1, 'field/swap.sw_idnum/from360': 1, 'field/swap.sw_storo/typed': 1
    });
    expect(only('effort')).toEqual({ 'effort/typed1to2/vets': 1 });
  });

  it('does not take the first answers for the next caller for an edit of the last vet', async () => {
    from360({ type: V360_CALLER, number: '711111111', call: 'c1' });
    answer('sw_storo', '500');
    await copy();
    from360({ type: V360_CALLER, number: '722222222', call: 'c2' });
    answer('sw_storo', '600');
    await settle();
    expect(only('next')).toEqual({ 'next/swap/none': 1 });
    expect(only('field')).toMatchObject({ 'field/swap.sw_callno/from360': 1 });
    from360({ type: V360_CALLER, number: '', call: '' });
  });

  it('starts the countdown vet over completely, so the next one does not get its order', async () => {
    const seconds = (n: number) => document.querySelector<HTMLElement>(`#autoClearChips [data-ac="${n}"]`)!.click();
    click('menuItemSettings');
    seconds(5);
    answer('sw_airtime_bal', '5'); answer('sw_storo', '500');
    await copy();
    const first = copied.at(-1)!;
    await vi.waitFor(() => expect(input('sw_storo').value).toBe(''), { timeout: 8000, interval: 100 });
    seconds(0);
    document.getElementById('settingsView')!.style.display = 'none';
    await settle();
    expect(only('event')).toEqual({ 'event/autoClear/happened': 1 });
    answer('sw_storo', '500'); answer('sw_airtime_bal', '5');
    await copy();
    const place = (note: string, x: RegExp) => note.search(x);
    expect(place(first, /Airtime/)).toBeLessThan(place(first, /Storo/));
    expect(place(copied.at(-1)!, /Storo/)).toBeLessThan(place(copied.at(-1)!, /Airtime/));
    expect(counts()['trace/swap/vets']).toBe(2);
  }, 15000);

  it('counts Decline that is closed again, but not one that is used', async () => {
    click('btnDecline'); click('btnDecline');
    await new Promise(r => setTimeout(r, 200));
    expect(only('event')).toEqual({ 'event/declineCancel/happened': 1 });
    click('btnDecline');
    document.querySelector<HTMLElement>('[data-reason]')!.click();
    await new Promise(r => setTimeout(r, 300));
    expect(only('event')).toEqual({ 'event/declineCancel/happened': 1 });
    expect(only('end')).toEqual({ 'end/swap/declined': 1 });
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
