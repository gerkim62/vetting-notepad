import { describe, expect, it, vi } from 'vitest';
import { HOME_EVENT, HOME_MS, HOME_PATH, goHome } from '../../src/lib/home-button.js';

// home.ts reaches View 360's router from the MAIN world and is optional-chained the whole way:
// `page.next?.router?.push?.('/home')`. When that router is not there it does nothing and says
// nothing. swap.ts:169 does not trust the event alone for that reason, and the Home button must not
// either - a button that silently does nothing is worse than one that reloads.
describe('what the Home button does when pressed', () => {
  const spy = () => {
    const seen: string[] = [];
    const doc = { dispatchEvent: (event: Event) => { seen.push(event.type); return true; } };
    return { doc, seen };
  };

  it('asks View 360 to route, before anything else', () => {
    const { doc, seen } = spy();
    goHome(doc, { pathname: '/other', assign: () => {} }, () => {});
    expect(seen).toEqual([HOME_EVENT]);
  });

  it('does not reload when the router got there on its own', () => {
    const { doc } = spy();
    const assign = vi.fn();
    let run = () => {};
    goHome(doc, { get pathname() { return '/home'; }, assign }, fn => { run = fn; });
    run();
    expect(assign).not.toHaveBeenCalled();
  });

  it('navigates the plain way when the router never moved', () => {
    const { doc } = spy();
    const assign = vi.fn();
    let run = () => {};
    goHome(doc, { pathname: '/accounts/12345', assign }, fn => { run = fn; });
    run();
    expect(assign).toHaveBeenCalledWith(HOME_PATH);
  });

  it('reads the path when the wait is over, not when the button was pressed', () => {
    // The whole point of waiting: the path at press time is never /home, so checking it then
    // would reload every single time and throw away the warm page the router keeps.
    const { doc } = spy();
    const assign = vi.fn();
    let path = '/accounts/12345';
    let run = () => {};
    goHome(doc, { get pathname() { return path; }, assign }, fn => { run = fn; });
    path = '/home';
    run();
    expect(assign).not.toHaveBeenCalled();
  });

  it('gives the router the same grace swap.ts allows it', () => {
    const { doc } = spy();
    let waited = -1;
    goHome(doc, { pathname: '/x', assign: () => {} }, (_run, ms) => { waited = ms; });
    expect(waited).toBe(HOME_MS);
    expect(HOME_MS).toBe(3000);
  });
});
