/** Where the button rests. `y` runs from 0 at the top to 1 at the bottom. */
export interface QuickPlace { left: boolean; y: number; corner: boolean; edge: boolean }

interface Spot {
  shape: 'round' | 'edge' | 'corner';
  left: boolean;
  /** Middle of the button. Without `cx` it rests at its side. */
  cy: number;
  cx?: number;
  /** Corner only: one of the two at the top. */
  top?: boolean;
}
/** The one box everything is drawn from: left, top, width, height, margin of the pill, and 0 (closed) to 1 (open). */
interface Drawn { l: number; t: number; w: number; h: number; g: number; o: number }
interface Drag { x: number; y: number; grabX: number; grabY: number; on: boolean }

export interface QuickButtonParts {
  dock: HTMLElement;
  main: HTMLElement;
  /** The button stays inside this, between the bar at the top and the one at the bottom. */
  area: HTMLElement;
  topBar: HTMLElement;
  /** The bars that can be at the bottom. Not all of them are always there. */
  bottomBars: HTMLElement[];
  onMoved: (place: QuickPlace) => void;
}

export const START_PLACE: QuickPlace = { left: false, y: 1, corner: false, edge: false };

const GLIDE_MS = 160;
const OPEN_AFTER_MS = 60;
const CLOSE_AFTER_MS = 200;
const DRAG_AFTER_PX = 6;
/** Between the button and the sides or bars, and the same to the middle of the button. */
const GAP = 4;
const NEAREST = 17 + GAP;
/** Around the button when it is open. */
const RIM = GAP - 1;
/** From a side to the middle of the button at rest: open, it ends level with the Copy button, 6px from the side. */
const AT_SIDE = 17 + RIM + 6;

const clamp = (v: number, min: number, max: number): number => Math.max(min, Math.min(max, v));

/** Reads a saved place. Anything unusable gives the start place. */
export function readPlace(saved: unknown): QuickPlace {
  if (typeof saved !== 'object' || saved === null || !('y' in saved) || typeof saved.y !== 'number' || !Number.isFinite(saved.y)) {
    return { ...START_PLACE };
  }
  const is = (key: string): boolean => Reflect.get(saved, key) === true;
  return { left: is('left'), y: clamp(saved.y, 0, 1), corner: is('corner'), edge: is('edge') };
}

/**
 * A round button that can be dragged anywhere, snaps to a side, and lets two more buttons slide out while the pointer rests on it.
 * All movement goes through `aim`: one box plus how far it is open, always starting from what is on screen at that moment.
 * Nothing here may get a CSS transition of its own, or the parts drift apart.
 */
export class QuickButton {
  private place: QuickPlace = { ...START_PLACE };
  private spot: Spot | null = null;
  private goal: Drawn | null = null;
  /** How far the drawing still is from the goal at the start of the glide. */
  private offset: Drawn | null = null;
  private startedAt = 0;
  private frame = 0;
  private drag: Drag | null = null;
  private wasDragged = false;
  private isOpen = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly parts: QuickButtonParts) {
    const { dock, area, topBar, bottomBars } = parts;
    dock.addEventListener('pointerenter', e => {
      if (e.pointerType === 'mouse' && !e.buttons && !this.drag) this.openSoon(true, OPEN_AFTER_MS);
    });
    dock.addEventListener('pointerleave', () => { if (!this.drag) this.openSoon(false, CLOSE_AFTER_MS); });
    dock.addEventListener('focusin', () => { if (dock.querySelector(':focus-visible')) this.open(true); });
    dock.addEventListener('focusout', () => { if (!this.drag) this.openSoon(false, CLOSE_AFTER_MS); });
    dock.addEventListener('pointerdown', e => this.grab(e));
    // The end of a drag is not a click. Clicks from the keyboard have no detail.
    dock.addEventListener('click', e => {
      if (this.wasDragged && e.detail) {
        e.stopPropagation();
        this.wasDragged = false;
      } else if (e.target instanceof Element && e.target.closest('button')) {
        this.open(false);
      }
    }, true);
    window.addEventListener('pointermove', e => this.move(e));
    window.addEventListener('pointerup', e => this.drop(e));
    window.addEventListener('pointercancel', e => this.drop(e));
    const observer = new ResizeObserver(() => {
      if (!this.drag) this.aim(this.rest());
    });
    for (const el of [area, topBar, ...bottomBars]) observer.observe(el);
    this.aim(this.rest());
  }

  setPlace(place: QuickPlace): void {
    this.place = place;
    if (!this.drag) this.aim(this.rest());
  }

  /** The free space, measured from the inside edge of the area. */
  private space() {
    const { area, topBar, bottomBars } = this.parts;
    const r = area.getBoundingClientRect();
    const x = r.left + area.clientLeft;
    const y = r.top + area.clientTop;
    const top = topBar.getBoundingClientRect().bottom - y;
    // Types with saved contacts have no bar at the bottom.
    const bars = bottomBars.filter(bar => bar.getClientRects().length).map(bar => bar.getBoundingClientRect().top - y);
    const bottom = Math.min(area.clientHeight, ...bars);
    return { x, y, width: area.clientWidth, top, bottom, min: top + NEAREST, max: bottom - NEAREST };
  }

  private target(s: Spot): Drawn {
    const b = this.space();
    const o = this.isOpen ? 1 : 0;
    if (s.shape === 'corner') return { l: s.left ? 0 : b.width - 34, t: s.top ? b.top : b.bottom - 34, w: 34, h: 34, g: 0, o };
    const cy = clamp(s.cy, b.min, b.max);
    if (s.shape === 'edge') {
      const w = this.isOpen ? 38 : 20;
      return { l: s.left ? 0 : b.width - w, t: cy - 20, w, h: 40, g: 0, o };
    }
    const cx = s.cx === undefined ? (s.left ? AT_SIDE : b.width - AT_SIDE) : clamp(s.cx, NEAREST, b.width - NEAREST);
    return { l: cx - 17, t: cy - 17, w: 34, h: 34, g: RIM, o };
  }

  private rest(): Spot {
    const { min, max } = this.space();
    const { left, y, corner, edge } = this.place;
    return { shape: corner ? 'corner' : edge ? 'edge' : 'round', left, top: corner && y < 0.5, cy: min + (max - min) * y };
  }

  /** What is left of the glide, from 1 to 0. */
  private remaining(): number {
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    return calm ? 0 : (1 - Math.min(1, (performance.now() - this.startedAt) / GLIDE_MS)) ** 3;
  }

  private drawn(goal: Drawn): Drawn {
    const from = this.offset;
    if (!from) return goal;
    const k = this.remaining();
    const at = (key: keyof Drawn): number => goal[key] + from[key] * k;
    return { l: at('l'), t: at('t'), w: at('w'), h: at('h'), g: at('g'), o: at('o') };
  }

  private paint(): void {
    if (!this.goal) return;
    const c = this.drawn(this.goal);
    const { style } = this.parts.dock;
    style.left = `${c.l}px`;
    style.top = `${c.t}px`;
    style.width = `${c.w}px`;
    style.height = `${c.h}px`;
    style.setProperty('--g', String(c.g));
    style.setProperty('--o', String(c.o));
    if (this.offset && this.remaining() > 0) {
      if (!this.frame) this.frame = requestAnimationFrame(() => { this.frame = 0; this.paint(); });
    } else {
      this.offset = null;
    }
  }

  /** Glides from what is on screen now. Without `glide`, one that is still running just goes on towards the new goal. */
  private aim(spot: Spot, glide = false): void {
    const from = this.goal && glide ? this.drawn(this.goal) : null;
    const goal = this.target(spot);
    this.spot = spot;
    this.goal = goal;
    if (from) {
      this.offset = { l: from.l - goal.l, t: from.t - goal.t, w: from.w - goal.w, h: from.h - goal.h, g: from.g - goal.g, o: from.o - goal.o };
      this.startedAt = performance.now();
    }
    const { dock } = this.parts;
    const { shape } = spot;
    // Near the top there is no room above, so the other buttons come out below.
    const down = shape === 'corner' ? Boolean(spot.top) : spot.cy < this.space().min + 78;
    dock.classList.toggle('at-edge', shape === 'edge');
    dock.classList.toggle('at-corner', shape === 'corner');
    dock.classList.toggle('at-right', !spot.left);
    dock.classList.toggle('opens-down', down);
    dock.classList.toggle('open', this.isOpen);
    dock.style.setProperty('--u', String({ round: 76, edge: 74, corner: 70 }[shape]));
    dock.style.setProperty('--d', String((shape === 'corner' ? 35 : 38) * (down ? 1 : -1)));
    this.paint();
  }

  private open(on: boolean): void {
    clearTimeout(this.timer);
    if (on === this.isOpen || !this.spot) return;
    this.isOpen = on;
    this.aim(this.spot, true);
  }

  private openSoon(on: boolean, ms: number): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.open(on), ms);
  }

  /** What the pointer means: past a side is the edge, past a side and the top or bottom is a corner. */
  private read(e: PointerEvent, drag: Drag): Spot {
    const b = this.space();
    const x = e.clientX - b.x;
    const y = e.clientY - b.y;
    const left = x < b.width / 2;
    const pastEnd = y < b.min - 6 || y > b.max + 6;
    if (pastEnd && (x < 24 || x > b.width - 24)) return { shape: 'corner', left, top: y < (b.min + b.max) / 2, cy: y };
    if (x < 14 || x > b.width - 14) return { shape: 'edge', left, cy: y - drag.grabY };
    return { shape: 'round', left, cx: x - drag.grabX, cy: y - drag.grabY };
  }

  private grab(e: PointerEvent): void {
    if (e.button) return;
    this.wasDragged = false;
    const r = this.parts.main.getBoundingClientRect();
    this.drag = {
      x: e.clientX, y: e.clientY, on: false,
      grabX: clamp(e.clientX - r.left - r.width / 2, -14, 14),
      grabY: clamp(e.clientY - r.top - r.height / 2, -14, 14)
    };
  }

  private move(e: PointerEvent): void {
    const { drag } = this;
    if (!drag) return;
    // Let go where the page could not see it.
    if (!e.buttons) return this.drop(e);
    const first = !drag.on;
    if (first) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < DRAG_AFTER_PX) return;
      clearTimeout(this.timer);
      drag.on = true;
      this.wasDragged = true;
      this.isOpen = false;
      this.parts.dock.classList.add('dragging');
    }
    const to = this.read(e, drag);
    const was = this.spot;
    const jumps = to.shape !== was?.shape || (to.shape !== 'round' && (to.left !== was.left || Boolean(to.top) !== Boolean(was.top)));
    this.aim(to, first || jumps);
  }

  private drop(e: PointerEvent): void {
    const { drag } = this;
    if (!drag) return;
    const to = drag.on ? this.read(e, drag) : null;
    this.drag = null;
    if (!to) return;
    this.parts.dock.classList.remove('dragging');
    const { min, max } = this.space();
    const y = to.shape === 'corner' ? Number(!to.top) : clamp((to.cy - min) / Math.max(1, max - min), 0, 1);
    this.place = { left: to.left, y, corner: to.shape === 'corner', edge: to.shape === 'edge' };
    this.aim(this.rest(), true);
    this.parts.onMoved(this.place);
  }
}
