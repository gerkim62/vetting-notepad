import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MessageLine, copiedMessage } from '../../src/lib/message-line.js';

describe('messages', () => {
  let el: HTMLElement;
  let line: MessageLine;
  const said = () => el.querySelector('.msg-text')?.textContent ?? '';
  const press = (selector: string) => el.querySelector<HTMLElement>(selector)!.click();
  const move = (movementX: number, type = 'pointermove') => el.dispatchEvent(Object.assign(new Event(type), { movementX, movementY: 0 }));
  const stay = (over = {}) => line.show({ key: 'a', reason: '1', text: 'Stay', ms: 0, tone: 'warn', ...over });
  beforeEach(() => {
    vi.useFakeTimers();
    el = document.createElement('div');
    line = new MessageLine(el);
  });

  it('goes away on its own, with a line for the time left', () => {
    line.show({ text: 'Copied', ms: 2000 });
    expect([said(), el.classList.contains('on'), el.querySelector<HTMLElement>('.msg-time')!.style.animationDuration]).toEqual(['Copied', true, '2000ms']);
    vi.advanceTimersByTime(2000);
    expect([said(), el.classList.contains('on')]).toEqual(['', false]);
  });

  it('shows the first line of a copied note, and only the reason of a declined one', () => {
    line.show(copiedMessage('Swap: Declined, line to swap pooled, visit RC\nName: JANE'));
    expect([el.querySelector('.msg-title')!.textContent, said(), el.querySelector<HTMLElement>('.msg-text')!.title])
      .toEqual(['Copied', 'line to swap pooled, visit RC', 'line to swap pooled, visit RC']);
    line.show(copiedMessage('\nOne\nTwo'));
    vi.advanceTimersByTime(2499);
    expect(said()).toBe('One');
    vi.advanceTimersByTime(1);
    expect(said()).toBe('');
  });

  it('leaves out the tick when the title is not good news, and gives an action its tip', () => {
    const run = vi.fn();
    line.show({ key: 'b', title: 'Decline', text: 'unless agent line', look: 'calm', tone: 'advice', ms: 0, actions: [{ label: 'Idle', tip: 'Why', run }] });
    expect([el.querySelector('.msg-title svg'), el.dataset.look, el.dataset.tone, el.querySelector<HTMLElement>('.msg-act')!.dataset.tip]).toEqual([null, 'calm', 'advice', 'Why']);
    press('.msg-act');
    expect([run.mock.calls.length, said()]).toEqual([1, '']);
    line.show({ title: 'Copied', text: 'x' });
    expect([el.querySelector('.msg-title svg') !== null, el.dataset.look]).toEqual([true, '']);
  });

  it('ends a short message early, and leaves one that stays', () => {
    stay();
    line.show({ text: 'Cleared', ms: 6000, actions: [{ label: 'Undo', run: () => {} }] });
    line.endPassing();
    expect(said()).toBe('Stay');
    line.endPassing();
    expect(said()).toBe('Stay');
  });

  it('brings a staying message back after a short one, without a time line', () => {
    stay();
    line.show({ text: 'Short', ms: 1000 });
    expect(said()).toBe('Short');
    vi.advanceTimersByTime(1000);
    expect([said(), el.dataset.tone, el.classList.contains('stays'), el.querySelector('.msg-time')]).toEqual(['Stay', 'warn', true, null]);
    vi.advanceTimersByTime(60000);
    expect(said()).toBe('Stay');
    line.clear('a');
    expect(said()).toBe('');
  });

  it('keeps a closed warning closed until its reason changes or it is over', () => {
    stay();
    press('.msg-close');
    stay({ text: 'Stay, more' });
    expect(said()).toBe('');
    stay({ reason: '2' });
    expect(said()).toBe('Stay');
    line.close();
    line.clear('a');
    stay({ reason: '2' });
    expect(said()).toBe('Stay');
  });

  it('only changes the words of a warning that is up', () => {
    stay({ actions: [{ label: 'Clear', run: () => {} }] });
    const button = el.querySelector('.msg-act');
    const run = vi.fn();
    stay({ text: 'Stay longer', actions: [{ label: 'Clear', run }] });
    expect([said(), el.querySelector('.msg-act') === button]).toEqual(['Stay longer', true]);
    press('.msg-act');
    expect(run).toHaveBeenCalled();
  });

  it('keeps a message that the action itself shows', () => {
    line.show({ text: 'Cleared', actions: [{ label: 'Undo', run: () => line.show({ text: 'Next' }) }] });
    press('.msg-act');
    expect(said()).toBe('Next');
  });

  it('lets a message that gives way wait behind the others', () => {
    stay({ text: 'Countdown' });
    line.show({ key: 'b', text: 'Behind', ms: 0, behind: true });
    expect(said()).toBe('Countdown');
    line.clear('a');
    expect(said()).toBe('Behind');
  });

  it('waits while the mouse moves on it, then goes on from there', () => {
    line.show({ text: 'Cleared', ms: 1000 });
    vi.advanceTimersByTime(600);
    move(3);
    expect(el.classList.contains('paused')).toBe(true);
    vi.advanceTimersByTime(5000);
    expect(said()).toBe('Cleared');
    move(0, 'pointerleave');
    vi.advanceTimersByTime(399);
    expect(said()).toBe('Cleared');
    vi.advanceTimersByTime(1);
    expect(said()).toBe('');
  });

  it('does not wait for a mouse that was already resting there', () => {
    line.show({ text: 'Cleared', ms: 1000 });
    move(0, 'pointerenter');
    move(0);
    vi.advanceTimersByTime(1000);
    expect(said()).toBe('');
  });

  it('is removed by a panel that opens, and holds what comes until it has closed', () => {
    stay();
    line.show({ text: 'Short', ms: 1000 });
    line.hold(true);
    expect(said()).toBe('');
    line.show({ text: 'From the panel', ms: 1000 });
    vi.advanceTimersByTime(3000);
    expect(said()).toBe('');
    line.hold(false);
    expect(said()).toBe('From the panel');
    vi.advanceTimersByTime(1000);
    expect(said()).toBe('Stay');
  });

  it('leaves room for the button when it sits there', () => {
    const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect;
    let button = rect(245, 440, 34, 34);
    line = new MessageLine(el, () => button);
    el.getBoundingClientRect = () => rect(0, 430, 283, 48);
    line.show({ text: 'Cleared' });
    expect([el.style.paddingLeft, el.style.paddingRight]).toEqual(['', '44px']);
    button = rect(4, 440, 34, 34);
    line.fit();
    expect([el.style.paddingLeft, el.style.paddingRight]).toEqual(['46px', '']);
    button = rect(4, 100, 34, 34);
    line.fit();
    expect([el.style.paddingLeft, el.style.paddingRight]).toEqual(['', '']);
  });
});
