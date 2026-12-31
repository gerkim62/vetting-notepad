import { afterEach, beforeEach, expect, it, vi } from 'vitest';

let saved: Record<string, unknown>;
let open: () => Promise<void>;
let resized: (win: object) => Promise<void>;
const create = vi.fn(async (_options: object) => ({ id: 7 }));
const update = vi.fn(async (_id: number, _options: object) => ({}));

beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  create.mockClear();
  update.mockClear();
  saved = {};
  const on = { addListener: () => {} };
  vi.stubGlobal('chrome', {
    action: { onClicked: { addListener: (f: typeof open) => { open = f; } } },
    runtime: { getURL: (path: string) => path, onMessage: on, onInstalled: on },
    tabs: { query: async () => [] },
    storage: { local: { get: async () => saved, set: async (items: object) => { Object.assign(saved, items); } } },
    windows: {
      create, update,
      get: async () => ({}),
      getLastFocused: async () => ({ left: 0, top: 0, width: 1280, height: 800 }),
      onBoundsChanged: { addListener: (f: typeof resized) => { resized = f; } },
      onRemoved: on
    }
  });
  await import('../../src/background.js');
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('first opens at 296px, against the right edge', async () => {
  await open();
  expect(create.mock.calls[0]?.[0]).toMatchObject({ width: 296, left: 984 });
});

it('widens a narrower saved window without moving its right edge', async () => {
  saved['vpad.windowBounds'] = { v: 2, left: 1009, top: 0, width: 271, height: 700 };
  await open();
  expect(create.mock.calls[0]?.[0]).toMatchObject({ width: 296, left: 984 });
});

it('keeps a wider saved window as it was', async () => {
  saved['vpad.windowBounds'] = { v: 2, left: 500, top: 10, width: 400, height: 700 };
  await open();
  expect(create.mock.calls[0]?.[0]).toMatchObject({ width: 400, left: 500, top: 10 });
});

it('puts a window dragged narrower back to 296px', async () => {
  await open();
  update.mockClear();
  await resized({ id: 7, state: 'normal', left: 0, top: 0, width: 295, height: 700 });
  expect(update).toHaveBeenCalledWith(7, { width: 296 });
  expect(saved['vpad.windowBounds']).toBeUndefined();
});
