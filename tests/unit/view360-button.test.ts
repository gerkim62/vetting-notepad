import { V360_SWAP_PAGE } from '../../src/lib/swap-page.js';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { V360_LINK, V360_UNDO, V360_UNDO_OVER, V360_UPDATE } from '../../src/lib/view360.js';
import { CALLER_INPUT_ID, CALL_ATTR, V360_CALLER, V360_HELLO, V360_SHOWN } from '../../src/lib/caller.js';
import { view360Page } from './view360-page.js';

const send = vi.fn();
let hello: (m: unknown, s: { id?: string }, r: () => void) => void;
const sent = (type: string) => send.mock.calls.map(c => c[0]).filter(m => m.type === type);
const button = () => document.querySelector<HTMLButtonElement>('#vpad-send-to-notepad')!;
const label = () => button().querySelector('span:not([aria-hidden])')!.textContent;
const viewAll = () => [...document.querySelectorAll('button')].find(b => b.textContent === 'View All')!;
const settle = () => vi.advanceTimersByTimeAsync(600);

beforeAll(async () => {
  vi.useFakeTimers();
  Object.assign(chrome.runtime, { id: 'me', sendMessage: send, onMessage: { addListener: (l: typeof hello) => { hello = l; } } });
  document.body.innerHTML = view360Page();
  await import('../../src/content/view360.js');
});
beforeEach(async () => {
  send.mockReset().mockResolvedValue({ ok: true });
  document.body.innerHTML = view360Page();
  await settle();
});
afterEach(() => vi.advanceTimersByTimeAsync(3000));

describe('Send to Notepad button', () => {
  it('sits under the title, not next to View All', () => {
    const title = viewAll().parentElement!.firstElementChild as HTMLElement;
    expect(button().parentElement!.parentElement).toBe(title);
    expect(title.style.flexDirection).toBe('column');
    expect(label()).toBe('Send to Notepad');
  });

  it('sends the customer, shows Sent with a tick, then returns to idle', async () => {
    button().click();
    await vi.advanceTimersByTimeAsync(0);
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ type: V360_LINK }));
    expect(button().dataset.state).toBe('sent');
    expect(label()).toBe('Sent');
    expect(button().querySelector('svg')).toBeTruthy();
    button().querySelector('.out')!.dispatchEvent(new Event('animationend'));
    expect(button().querySelectorAll('span')).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(2500);
    expect(label()).toBe('Send to Notepad');
  });

  it('never stacks labels when clicked quickly', async () => {
    send.mockRejectedValueOnce(new Error('closed'));
    button().click();
    await vi.advanceTimersByTimeAsync(0);
    expect(label()).toBe('Open notepad');
    button().click();
    await vi.advanceTimersByTimeAsync(0);
    expect(label()).toBe('Sent');
    expect(button().querySelectorAll('span')).toHaveLength(2);
  });

  it('says so while the card is still loading', async () => {
    document.body.innerHTML = view360Page({ msisdn: '733333333' }).replace('01234567', 'N/A');
    await settle();
    button().click();
    expect(label()).toBe('Still loading…');
    expect(sent(V360_LINK)).toEqual([]);
  });

  it('comes back with its state and layout when View 360 redraws the title', async () => {
    button().click();
    await vi.advanceTimersByTimeAsync(0);
    const title = viewAll().parentElement!.firstElementChild!;
    title.outerHTML = '<div><p>Bio Card</p></div>';
    await settle();
    expect(document.querySelectorAll('#vpad-send-to-notepad')).toHaveLength(1);
    expect(label()).toBe('Sent');
    expect((viewAll().parentElement!.firstElementChild as HTMLElement).style.flexDirection).toBe('column');
    await vi.advanceTimersByTimeAsync(2500);
    expect(label()).toBe('Send to Notepad');
  });

  it('keeps updating the linked customer after a click, but not because its own label changed', async () => {
    button().click();
    await vi.advanceTimersByTimeAsync(3000);
    expect(sent(V360_UPDATE)).toHaveLength(0);
    [...document.querySelectorAll('p')].find(p => p.textContent === '3000 KES')!.textContent = '4000 KES';
    await settle();
    expect(sent(V360_UPDATE)).toHaveLength(1);
  });

  it('keeps the dialled numbers of a page after the next one is opened', async () => {
    document.body.innerHTML = view360Page({ fdnPage: '1–3 of 4' });
    await settle();
    button().click();
    await vi.advanceTimersByTimeAsync(3000);
    document.body.innerHTML = view360Page({ fdnPage: '4–4 of 4', fdn: [['(+700) 000-004', '2']] });
    await settle();
    const { fdns } = sent(V360_UPDATE).at(-1).snapshot.refs;
    expect(fdns.values).toEqual(expect.arrayContaining(['700000001', '700000004']));
    expect(fdns.complete).toBe(true);
  });
});

describe('Undo beside the button', () => {
  const undo = () => document.querySelector<HTMLButtonElement>('#vpad-undo-send')!;
  const isOn = () => undo().classList.contains('on');
  const click = async () => { button().click(); await vi.advanceTimersByTimeAsync(0); };
  afterEach(() => vi.advanceTimersByTimeAsync(9000));

  it('shows only after a Send that worked, and goes after eight seconds', async () => {
    await vi.advanceTimersByTimeAsync(9000);
    expect(isOn()).toBe(false);
    send.mockResolvedValueOnce({ ok: false });
    await click();
    expect(isOn()).toBe(false);
    await click();
    expect(isOn()).toBe(true);
    await vi.advanceTimersByTimeAsync(7900);
    expect(isOn()).toBe(true);
    await vi.advanceTimersByTimeAsync(200);
    expect(isOn()).toBe(false);
  });

  it('stays while the mouse is on it', async () => {
    await click();
    undo().dispatchEvent(new Event('pointerenter'));
    await vi.advanceTimersByTimeAsync(20000);
    expect(isOn()).toBe(true);
    undo().dispatchEvent(new Event('pointerleave'));
    await vi.advanceTimersByTimeAsync(3100);
    expect(isOn()).toBe(false);
  });

  it('asks the notepad once, and sends no later details of that customer', async () => {
    document.body.innerHTML = view360Page({ msisdn: '744444444' });
    await settle();
    await click();
    undo().click();
    undo().click();
    await vi.advanceTimersByTimeAsync(0);
    expect([sent(V360_UNDO).length, isOn(), label()]).toEqual([1, false, 'Send to Notepad']);
    [...document.querySelectorAll('p')].find(p => p.textContent === '3000 KES')!.textContent = '4000 KES';
    await settle();
    expect(sent(V360_UPDATE)).toHaveLength(0);
  });

  it('goes when the notepad says it is over, and when another customer is opened', async () => {
    await click();
    hello({ type: V360_UNDO_OVER }, { id: 'someone else' }, vi.fn());
    expect(isOn()).toBe(true);
    hello({ type: V360_UNDO_OVER }, { id: 'me' }, vi.fn());
    expect(isOn()).toBe(false);
    await click();
    document.body.innerHTML = view360Page();
    await settle();
    expect(isOn()).toBe(true);
    document.body.innerHTML = view360Page({ msisdn: '755555555' });
    await settle();
    expect(isOn()).toBe(false);
  });
});

describe('telling the notepad about calls and customers', () => {
  const boxHtml = (number = '', call = '') => `<input type="hidden" id="${CALLER_INPUT_ID}" value="${number}" ${CALL_ATTR}="${call}">`;
  const input = () => document.getElementById(CALLER_INPUT_ID)!;
  const set = (number: string, call: string) => {
    input().setAttribute('value', number);
    input().setAttribute(CALL_ATTR, call);
  };
  const told = () => sent(V360_CALLER).map(m => `${m.number} ${m.call}`.trim());
  const soon = () => vi.advanceTimersByTimeAsync(0);
  beforeEach(async () => {
    document.body.insertAdjacentHTML('beforeend', boxHtml());
    await vi.advanceTimersByTimeAsync(6000);
    send.mockClear();
  });

  it('reports a call at once when it starts and ends, number and hash in one report', async () => {
    set('711111111', 'a1');
    await soon();
    expect(sent(V360_CALLER)).toEqual([{ type: V360_CALLER, number: '711111111', call: 'a1' }]);
    set('711111111', 'a1');
    await soon();
    set('', '');
    await soon();
    set('hello', 'x1');
    await soon();
    expect(told()).toEqual(['711111111 a1', '']);
  });

  it('reports the same number again when the hash is new', async () => {
    set('711111111', 'a1');
    await soon();
    set('711111111', 'a2');
    await soon();
    expect(told()).toEqual(['711111111 a1', '711111111 a2']);
  });

  it('says nothing about a number with a missing or bad hash', async () => {
    set('711111111', '');
    await soon();
    set('711111111', 'a b');
    await soon();
    input().removeAttribute(CALL_ATTR);
    await soon();
    expect(told()).toEqual([]);
    set('711111111', 'a1');
    await soon();
    expect(told()).toEqual(['711111111 a1']);
  });

  it('follows the input when the page removes it and adds it back', async () => {
    set('711111111', 'a1');
    await soon();
    const old = input();
    old.remove();
    await soon();
    document.body.insertAdjacentHTML('beforeend', boxHtml('711111111', 'a1'));
    await soon();
    expect(told()).toEqual(['711111111 a1']);
    old.setAttribute('value', '733333333');
    set('722222222', 'b1');
    await soon();
    input().outerHTML = boxHtml('744444444', 'c1');
    await soon();
    expect(told()).toEqual(['711111111 a1', '722222222 b1', '744444444 c1']);
  });

  it('does not miss a change that comes while the notepad is being told', async () => {
    let answerNow = (_: unknown) => {};
    send.mockImplementationOnce(() => new Promise(r => { answerNow = r; }));
    set('711111111', 'a1');
    await soon();
    set('722222222', 'b1');
    await soon();
    expect(told()).toEqual(['711111111 a1']);
    answerNow({ ok: true });
    await soon();
    expect(told()).toEqual(['711111111 a1', '722222222 b1']);
  });

  it('says it when a notepad opens, after finding none, and repeats itself for the next one', async () => {
    send.mockRejectedValue(new Error('closed'));
    set('722222222', 'b1');
    await vi.advanceTimersByTimeAsync(5000);
    send.mockReset().mockResolvedValue({ ok: true });
    for (let i = 1; i <= 2; i++) {
      hello({ type: V360_HELLO }, { id: 'me' }, () => {});
      await soon();
      expect(told()).toEqual(Array(i).fill('722222222 b1'));
    }
    expect(sent(V360_SHOWN)).toEqual([{ type: V360_SHOWN, idNumber: '01234567' }, { type: V360_SHOWN, idNumber: '01234567' }]);
  });

  it('says nothing about calls without the input, and does not look on a timer', async () => {
    input().remove();
    await settle();
    const look = vi.spyOn(document, 'getElementById');
    await vi.advanceTimersByTimeAsync(10000);
    expect(look).not.toHaveBeenCalled();
    look.mockRestore();
    hello({ type: V360_HELLO }, { id: 'me' }, () => {});
    await soon();
    expect(told()).toEqual([]);
  });

  it('reports another customer without being linked, and sends only the ID number', async () => {
    document.body.innerHTML = view360Page({ msisdn: '722222222', id: '7654321' });
    await settle();
    const all = send.mock.calls.map(c => c[0] as { type: string });
    expect(all.filter(m => m.type !== V360_SWAP_PAGE)).toEqual([{ type: V360_SHOWN, idNumber: '7654321' }]);
    // For the Swap button: which line is open, and nothing else about the customer.
    const text = JSON.stringify(all.filter(m => m.type === V360_SWAP_PAGE));
    expect(text).toContain('722222222');
    expect(text).not.toMatch(/JANE|DOE|7654321|1990/);
  });
});
