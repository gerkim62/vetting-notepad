import { expect, it, vi } from 'vitest';
import { CALLER_INPUT_ID, CALL_ATTR, V360_CALLER } from '../../src/lib/caller.js';

it('after a reload, gives the call a moment to come back before saying it ended', async () => {
  vi.useFakeTimers();
  const send = vi.fn(async (_: { type: string }) => ({ ok: true }));
  const told = () => send.mock.calls.map(c => c[0]).filter(m => m.type === V360_CALLER);
  Object.assign(chrome.runtime, { id: 'me', sendMessage: send, onMessage: { addListener: () => {} } });
  document.body.innerHTML = `<input type="hidden" id="${CALLER_INPUT_ID}" value="" ${CALL_ATTR}="">`;
  await import('../../src/content/view360.js');
  await vi.advanceTimersByTimeAsync(4000);
  expect(told()).toEqual([]);
  await vi.advanceTimersByTimeAsync(2000);
  expect(told()).toEqual([{ type: V360_CALLER, number: '', call: '' }]);
});
