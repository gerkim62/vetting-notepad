import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CALLER_INPUT_ID, CALL_ATTR, V360_ASK_NUMBER } from '../../src/lib/caller.js';
import { view360Page } from './view360-page.js';

/** What the notepad answers. null means it is closed. */
let answer: unknown = null;
const ask = vi.fn();
const send = vi.fn(async (m: { type: string }) => {
  if (answer === null) throw new Error('closed');
  if (m.type !== V360_ASK_NUMBER) return { ok: true };
  ask(m);
  return answer;
});
const submit = vi.fn((e: Event) => e.preventDefault());
const click = vi.fn();
const typed = vi.fn();
const settle = () => vi.advanceTimersByTimeAsync(700);
const box = () => document.querySelector<HTMLInputElement>('[name="calling_number"]')!;
const others = () => [...document.querySelectorAll<HTMLInputElement>('.other')].map(i => i.value);
function open(value = '') {
  document.body.insertAdjacentHTML('beforeend', `<div role="dialog"><form>
    <input class="other" name="msisdn"><input type="text" name="calling_number" value="${value}"><input class="other" name="reason">
    <button type="button">Cancel</button><button type="submit">PROCEED</button></form></div>`);
}
const close = () => document.querySelector('[role="dialog"]')?.remove();
const hodari = (value: string) => document.body.insertAdjacentHTML('beforeend', `<input type="hidden" id="${CALLER_INPUT_ID}" value="${value}" ${CALL_ATTR}="c1">`);

beforeAll(async () => {
  vi.useFakeTimers();
  Object.assign(chrome.runtime, { id: 'me', sendMessage: send, onMessage: { addListener: () => {} } });
  window.matchMedia ??= vi.fn(() => ({ matches: false })) as never;
  document.addEventListener('submit', submit);
  document.addEventListener('click', click);
  document.addEventListener('input', e => typed((e.target as HTMLInputElement).name));
  await import('../../src/content/view360.js');
});
beforeEach(async () => {
  answer = { number: '712345678' };
  document.body.innerHTML = view360Page();
  await settle();
  vi.clearAllMocks();
});
afterEach(() => {
  expect(submit).not.toHaveBeenCalled();
  expect(click).not.toHaveBeenCalled();
  expect(others().join('')).toBe('');
});

describe('calling number in the SIM Swap pop-up', () => {
  it('fills the empty box as if typed, and touches nothing else', async () => {
    open();
    await settle();
    expect(box().value).toBe('712345678');
    expect(typed.mock.calls).toEqual([['calling_number']]);
    expect(ask.mock.calls).toEqual([[{ type: V360_ASK_NUMBER, idNumber: '01234567' }]]);
  });

  it('leaves a box with a value alone, and does not fill it later', async () => {
    open('798765432');
    await settle();
    expect(box().value).toBe('798765432');
    box().value = '';
    document.body.append('x');
    await settle();
    expect(box().value).toBe('');
  });

  it('does not refill a box the agent emptied, even if it is redrawn, but fills the next opening', async () => {
    open();
    await settle();
    box().value = '';
    box().replaceWith(box().cloneNode());
    box().value = '';
    await settle();
    expect(box().value).toBe('');
    close();
    await settle();
    open();
    await settle();
    expect(box().value).toBe('712345678');
  });

  it('gives way to an agent who types first', async () => {
    open();
    await vi.advanceTimersByTimeAsync(100);
    box().value = '7';
    await settle();
    expect(box().value).toBe('7');
  });

  it.each(['0712345678', '254712345678', '+254 712 345 678', '712345678'])('writes %s as nine digits', async number => {
    hodari(number);
    open();
    await settle();
    expect(box().value).toBe('712345678');
    expect(ask).not.toHaveBeenCalled();
  });

  it('asks the notepad when the number on the page is not usable', async () => {
    hodari('no call');
    open();
    await settle();
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it.each([[null], [{ number: '' }], [{ number: '12345' }], [{ number: 7 }], [undefined], ['712345678']])('stays empty when the notepad answers %o', async reply => {
    answer = reply;
    open();
    await settle();
    expect(box().value).toBe('');
    expect(typed).not.toHaveBeenCalled();
  });

  it('stays empty when 360 moved to another customer before the answer came', async () => {
    const usual = send.getMockImplementation()!;
    send.mockImplementation(async m => {
      if (m.type !== V360_ASK_NUMBER) return usual(m);
      const id = [...document.querySelectorAll('p')].find(p => p.textContent === '01234567');
      if (id) id.textContent = '7654321';
      return { number: '712345678' } as never;
    });
    open();
    await settle();
    send.mockImplementation(usual);
    expect(box().value).toBe('');
  });

  it('ignores a box outside a pop-up, or in one that is hidden', async () => {
    document.body.insertAdjacentHTML('beforeend', '<input name="calling_number">');
    await settle();
    expect(box().value).toBe('');
    box().remove();
    document.body.insertAdjacentHTML('beforeend', '<div aria-hidden="true"><div role="dialog"><input name="calling_number"></div></div>');
    await settle();
    expect(box().value).toBe('');
  });

  it('does not fill a pop-up that was closed while it was asking', async () => {
    open();
    await vi.advanceTimersByTimeAsync(100);
    close();
    await settle();
    expect(typed).not.toHaveBeenCalled();
  });
});
