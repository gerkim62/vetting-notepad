import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QuickButton, START_PLACE, readPlace, type QuickPlace } from '../../src/lib/quick-button.js';

const rect = (el: Element, x: number, y: number, w: number, h: number) => {
  el.getBoundingClientRect = () => new DOMRect(x, y, w, h);
};
let dock: HTMLElement, main: HTMLElement, moved: QuickPlace[], clicks: number, button: QuickButton;
const fire = (el: EventTarget, type: string, x = 0, y = 0, buttons = 0) =>
  el.dispatchEvent(Object.assign(new MouseEvent(type, { bubbles: true, clientX: x, clientY: y, buttons, detail: 1 }), { pointerType: 'mouse' }));
const at = () => [dock.style.left, dock.style.top, dock.style.width].map(parseFloat);
const dragTo = (x: number, y: number) => {
  fire(main, 'pointerdown', 273, 400, 1); fire(window, 'pointermove', x, y, 1); fire(window, 'pointerup', x, y); fire(main, 'click', x, y);
};

beforeEach(() => {
  vi.useFakeTimers();
  globalThis.DOMRect ??= class { constructor(public x: number, public y: number, public width: number, public height: number) {}
    get left() { return this.x; } get top() { return this.y; } get right() { return this.x + this.width; } get bottom() { return this.y + this.height; } } as never;
  globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} } as never;
  window.matchMedia = vi.fn(() => ({ matches: true })) as never;
  document.body.innerHTML = '<div id="a"><i id="t"></i><i id="b"></i><div id="d"><button id="m"></button><button id="p"></button></div></div>';
  const [a, t, b] = ['a', 't', 'b'].map(i => document.getElementById(i)!);
  dock = document.getElementById('d')!; main = document.getElementById('m')!;
  rect(a!, 0, 0, 300, 500); rect(t!, 0, 0, 300, 40); rect(b!, 0, 460, 300, 40);
  b!.getClientRects = () => [1] as never;
  Object.defineProperty(a, 'clientWidth', { value: 300 }); Object.defineProperty(a, 'clientHeight', { value: 500 });
  rect(main, 256, 383, 34, 34);
  moved = []; clicks = 0;
  main.addEventListener('click', () => { clicks++; });
  button = new QuickButton({ dock, main, area: a!, topBar: t!, bottomBars: [b!], onMoved: p => moved.push(p) });
});
afterEach(() => { vi.useRealTimers(); });

describe('quick button', () => {
  it('starts right by the bottom right corner', () => {
    expect(at()).toEqual([262, 422, 34]);
  });
  it('snaps to the nearest side, and a drag is not a click', () => {
    dragTo(100, 200);
    expect(at()[0]).toBe(4);
    expect(moved[0]).toMatchObject({ left: true, edge: false, corner: false });
    expect(clicks).toBe(0);
    fire(main, 'pointerdown', 20, 200, 1); fire(window, 'pointerup', 20, 200); fire(main, 'click', 20, 200);
    expect(clicks).toBe(1);
  });
  it('flattens at the edge, also when let go outside the panel', () => {
    dragTo(340, 250);
    expect(moved[0]).toMatchObject({ left: false, edge: true });
    expect(at()).toEqual([280, 230, 20]);
  });
  it('tucks into a corner without covering the bars', () => {
    dragTo(2, 5);
    expect(moved[0]).toMatchObject({ left: true, corner: true, y: 0 });
    expect(at()).toEqual([0, 40, 34]);
    expect(dock.classList.contains('opens-down')).toBe(true);
  });
  it('glides on when the panel changes size on the way', () => {
    window.matchMedia = vi.fn(() => ({ matches: false })) as never;
    dragTo(100, 200);
    vi.advanceTimersByTime(40);
    button.setPlace(moved[0]!);
    expect(at()[0]).toBeGreaterThan(4);
    vi.advanceTimersByTime(300);
    expect(at()[0]).toBe(4);
  });
  it('opens after resting on it, and not in passing', () => {
    fire(dock, 'pointerenter'); vi.advanceTimersByTime(40); fire(dock, 'pointerleave'); vi.advanceTimersByTime(500);
    expect(dock.classList.contains('open')).toBe(false);
    fire(dock, 'pointerenter'); vi.advanceTimersByTime(60);
    expect(dock.classList.contains('open')).toBe(true);
    fire(dock, 'pointerleave'); vi.advanceTimersByTime(200);
    expect(dock.classList.contains('open')).toBe(false);
  });
  it('reads a saved place, and ignores a broken one', () => {
    button.setPlace(readPlace({ left: true, y: 0, corner: false, edge: false }));
    expect(at()).toEqual([4, 44, 34]);
    for (const bad of [null, 5, {}, { y: 'x' }, { y: NaN }]) expect(readPlace(bad)).toEqual(START_PLACE);
    expect(readPlace({ y: 9 }).y).toBe(1);
  });
});
