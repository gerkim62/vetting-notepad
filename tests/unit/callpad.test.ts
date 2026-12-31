import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  formatCallPadCopyAll,
  migrateCallpadStorage,
  serializeCallPad,
  SmartCallPad,
  readPads
} from '../../src/lib/callpad.js';

describe('Smart CallPad Component & Helpers', () => {
  describe('Pure Helpers', () => {
    it('formats copy all text by joining non-empty lines with newline and skipping empty/whitespace lines', () => {
      const lines = ['0712345678', '   ', 'Ticket-99881', 'Customer called about reversal', '', '  \n  '];
      const res = formatCallPadCopyAll(lines);
      expect(res).toBe('0712345678\nTicket-99881\nCustomer called about reversal');
    });

    it('returns empty string if lines is not array or all lines are empty', () => {
      expect(formatCallPadCopyAll(null)).toBe('');
      expect(formatCallPadCopyAll(['', '  ', '   '])).toBe('');
    });

    describe('migrateCallpadStorage', () => {
      it('preserves existing vpad.callpad_lines and marks legacy keys for removal', () => {
        const storage = {
          'vpad.callpad_lines': ['Line 1', 'Line 2'],
          'vpad.callpad_text': 'Old text',
          'vpad.callpad_keys': [{ key: 'K1' }]
        };
        const result = migrateCallpadStorage(storage);
        expect(result.lines).toEqual(['Line 1', 'Line 2']);
        expect(result.keysToRemove).toContain('vpad.callpad_text');
        expect(result.keysToRemove).toContain('vpad.callpad_keys');
      });

      it('migrates from vpad.callpad_text if vpad.callpad_lines is missing', () => {
        const storage = {
          'vpad.callpad_text': 'Line A\nLine B\nLine C'
        };
        const result = migrateCallpadStorage(storage);
        expect(result.lines).toEqual(['Line A', 'Line B', 'Line C']);
        expect(result.keysToRemove).toEqual(['vpad.callpad_text']);
      });

      it('migrates from vpad.callpad_freetext if vpad.callpad_lines is missing', () => {
        const storage = {
          'vpad.callpad_freetext': 'Note 1\r\nNote 2'
        };
        const result = migrateCallpadStorage(storage);
        expect(result.lines).toEqual(['Note 1', 'Note 2']);
        expect(result.keysToRemove).toEqual(['vpad.callpad_freetext']);
      });

      it('migrates from vpad.callpad_keys array if modern keys are missing', () => {
        const storage = {
          'vpad.callpad_keys': [{ key: '0711000111' }, { key: '' }, { key: 'Ticket-100' }]
        };
        const result = migrateCallpadStorage(storage);
        expect(result.lines).toEqual(['0711000111', 'Ticket-100']);
        expect(result.keysToRemove).toEqual(['vpad.callpad_keys']);
      });

      it('defaults to [\'\'] if storage is empty or invalid, never returning empty array', () => {
        expect(migrateCallpadStorage({})).toEqual({ lines: [''], keysToRemove: [] });
        expect(migrateCallpadStorage({ 'vpad.callpad_lines': [] }).lines).toEqual(['']);
      });
    });

    describe('serializeCallPad', () => {
      it('serializes lines properly and defaults to [\'\'] if empty or invalid', () => {
        expect(serializeCallPad(['First', 'Second'])).toEqual(['First', 'Second']);
        expect(serializeCallPad([])).toEqual(['']);
        expect(serializeCallPad(null)).toEqual(['']);
      });
    });
  });

  describe('SmartCallPad', () => {
    let container: HTMLElement, pad: SmartCallPad, saved: unknown[], copied: string[], ok: boolean;
    const make = (initialLines: string[], more = {}) => {
      pad = new SmartCallPad({
        container, initialPads: [initialLines.join('\n')], onSave: (...s) => { saved.push(s); }, onCopy: async t => { if (ok) copied.push(t); return ok; }, ...more
      });
    };
    const box = () => container.querySelector('textarea')!;
    const el = (id: string) => container.querySelector<HTMLButtonElement>(`#${id}`)!;
    const type = (text: string) => { box().value = text; box().dispatchEvent(new Event('input', { bubbles: true })); };
    const flush = () => vi.advanceTimersByTimeAsync(0);
    const select = (from: number, to: number) => {
      box().focus();
      box().setSelectionRange(from, to);
      document.dispatchEvent(new Event('selectionchange'));
    };
    const allows = (key: string, repeat: boolean) => box().dispatchEvent(new KeyboardEvent('keydown', { key, repeat, bubbles: true, cancelable: true }));

    beforeEach(() => {
      vi.useFakeTimers();
      container = document.createElement('div');
      document.body.appendChild(container);
      saved = []; copied = []; ok = true;
    });
    afterEach(() => { pad.destroy(); vi.useRealTimers(); container.remove(); });

    it('holds all lines in one text box, so that a highlight can cover several', async () => {
      make(['0722000000', 'ID: 12345678', 'Third']);
      expect(container.querySelectorAll('textarea')).toHaveLength(1);
      expect(box().value).toBe('0722000000\nID: 12345678\nThird');
      expect(el('callpadBtnCopyAll').title).toBe('Copy all lines');
      select(5, 14);
      expect(el('callpadBtnCopyAll').title).toBe('Copy what is highlighted');
      el('callpadBtnCopyAll').click();
      await flush();
      expect(copied).toEqual(['00000\nID:']);
    });

    it('keeps one numbered row per line, with a copy button where there is text', () => {
      make(['a']);
      type('a\n\nc');
      expect([...container.querySelectorAll('.callpad-row')].map(r => r.classList.contains('has'))).toEqual([true, false, true]);
      type('a');
      expect(container.querySelectorAll('.callpad-row')).toHaveLength(1);
      make([]);
      expect(pad.getPads()).toEqual(['']);
      expect(container.querySelectorAll('.callpad-row')).toHaveLength(1);
    });

    it('marks the line with the caret', () => {
      make(['one', 'two']);
      select(5, 5);
      expect([...container.querySelectorAll('.callpad-row')].map(r => r.classList.contains('on'))).toEqual([false, true]);
    });

    it('scrolls to the caret when the text grew past the box', () => {
      make(['one']);
      box().focus();
      const y = (top: number, bottom: number) => () => ({ top, bottom, height: bottom - top }) as DOMRect;
      el('callpadLines').getBoundingClientRect = y(100, 300);
      const row = container.querySelector('.callpad-row')!;
      row.getBoundingClientRect = y(320, 340);
      type('one more');
      expect(el('callpadLines').scrollTop).toBe(43);
      row.getBoundingClientRect = y(150, 170);
      type('one');
      expect(el('callpadLines').scrollTop).toBe(43);
    });

    it('copies one line, or all lines that are not empty, and says so', async () => {
      make(['one', '', 'two']);
      const line = container.querySelectorAll<HTMLElement>('.callpad-cp-btn')[2]!;
      line.click();
      el('callpadBtnCopyAll').click();
      await flush();
      expect(copied).toEqual(['two', 'one\ntwo']);
      expect(line.classList.contains('done')).toBe(true);
      expect(el('callpadBtnCopyAll').textContent).toBe('Copied');
      vi.advanceTimersByTime(1100);
      expect(line.classList.contains('done')).toBe(false);
      expect(el('callpadBtnCopyAll').textContent).toBe('Copy');
    });

    it('never says Copied when nothing was copied', async () => {
      make(['']);
      expect(el('callpadBtnCopyAll').disabled).toBe(true);
      type('one');
      expect(el('callpadBtnCopyAll').disabled).toBe(false);
      ok = false;
      container.querySelector<HTMLElement>('.callpad-cp-btn')!.click();
      el('callpadBtnCopyAll').click();
      await flush();
      expect(el('callpadBtnCopyAll').textContent).toBe('Failed');
      expect(container.querySelector('.done')).toBeNull();
    });

    it('stops a held key at the end of its line', () => {
      make(['one', 'two']);
      select(4, 4);
      expect([allows('Backspace', true), allows('Backspace', false), allows('Enter', true), allows('Enter', false)]).toEqual([false, true, false, true]);
      select(3, 3);
      expect([allows('Delete', true), allows('Backspace', true)]).toEqual([false, true]);
      select(0, 7);
      expect(allows('Backspace', true)).toBe(true);
    });

    it('saves shortly after typing, or at once when the box is left', () => {
      make(['Initial']);
      type('Updated');
      vi.advanceTimersByTime(199);
      expect(saved).toEqual([]);
      vi.advanceTimersByTime(1);
      expect(saved).toEqual([[['Updated'], 0]]);
      type('Again');
      box().dispatchEvent(new Event('change'));
      vi.advanceTimersByTime(500);
      expect(saved).toEqual([[['Updated'], 0], [['Again'], 0]]);
    });

    it('wraps long lines unless that was switched off', () => {
      const wraps: boolean[] = [];
      make(['x'], { onSaveWrap: (w: boolean) => { wraps.push(w); } });
      const wrapped = () => el('callpadLines').classList.contains('wrap');
      expect(wrapped()).toBe(true);
      el('callpadWrapBtn').click();
      expect([wrapped(), el('callpadWrapBtn').getAttribute('aria-pressed'), wraps]).toEqual([false, 'false', [false]]);
      make(['x'], { initialWrap: false });
      expect(wrapped()).toBe(false);
    });

    it('clears on a second click only, within 2.5 seconds', () => {
      make(['one', 'two']);
      const clear = el('callpadBtnClear');
      clear.click();
      vi.advanceTimersByTime(2500);
      clear.click();
      document.body.click();
      clear.click();
      expect(pad.getPads()).toEqual(['one\ntwo']);
      clear.click();
      expect(pad.getPads()).toEqual(['']);
    });

    const tabs = () => [...container.querySelectorAll<HTMLButtonElement>('[data-pad]')];
    const open = () => tabs().findIndex(b => b.getAttribute('aria-pressed') === 'true');
    const add = () => container.querySelector<HTMLButtonElement>('.callpad-new')!;

    it('keeps several pads apart', () => {
      make(['first']);
      expect(tabs().map(b => b.textContent)).toEqual(['Callpad']);
      add().click();
      expect(tabs().map(b => b.textContent)).toEqual(['1', '2']);
      expect([tabs().length, open(), box().value, document.activeElement === box()]).toEqual([2, 1, '', true]);
      type('second\nmore');
      tabs()[0]!.click();
      expect([box().value, open(), tabs()[1]!.title]).toEqual(['first', 0, 'second']);
      vi.advanceTimersByTime(200);
      expect(saved.at(-1)).toEqual([['first', 'second\nmore'], 0]);
    });

    it('goes to a pad that is still empty instead of adding another, and stops at six', () => {
      make(['first']);
      add().click();
      tabs()[0]!.click();
      add().click();
      expect([tabs().length, open()]).toEqual([2, 1]);
      pad.setPads(Array.from({ length: 6 }, (_, i) => `pad ${i}`));
      expect(add().disabled).toBe(true);
    });

    it('removes an empty pad with one click, but never the last one', () => {
      make(['first']);
      add().click();
      expect(el('callpadBtnClear').title).toBe('Remove this Callpad');
      el('callpadBtnClear').click();
      expect([pad.getPads(), open()]).toEqual([['first'], 0]);
      type('');
      expect(el('callpadBtnClear').disabled).toBe(true);
    });

    it('disarms the bin when another pad is opened', () => {
      make(['first']);
      pad.setPads(['a', 'b']);
      el('callpadBtnClear').click();
      tabs()[1]!.click();
      el('callpadBtnClear').click();
      expect(pad.getPads()).toEqual(['a', 'b']);
    });

    it('reads saved pads, and the single pad from before', () => {
      expect(readPads({ pads: ['a', 5, 'b'], open: 1 }, ['x'])).toEqual({ pads: ['a', 'b'], open: 1 });
      expect(readPads({ pads: ['a'], open: 7 }, ['x'])).toEqual({ pads: ['a'], open: 0 });
      for (const none of [null, 'x', {}, { pads: [] }]) expect(readPads(none, ['x', 'y'])).toEqual({ pads: ['x\ny'], open: 0 });
    });
  });
});
