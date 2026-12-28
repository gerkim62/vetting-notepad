import { readFileSync } from 'node:fs';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import config from '../../src/safaricom-vetting-config.json';
import { V360_SWAP_PAGE, readSwapPage, type SwapCommand, type SwapPage } from '../../src/lib/swap-page.js';
import { CALLER, LINE, SERIAL, answers, callerChecks, calling, form, lineChecks, page } from './swap-screens.js';

/** The notepad itself, with a View 360 that shows whatever the test says. */
type Listener = (m: unknown, s: { id?: string; url?: string; tab?: { id: number } }, r: (x: unknown) => void) => void;
let listener: Listener;
let copied = '';
let screen = '';
let caller = '';
const sent: SwapCommand[] = [];
let react: (c: SwapCommand) => void = () => {};

const read = (): SwapPage => {
  const doc = document.implementation.createHTMLDocument();
  doc.body.innerHTML = page() + screen;
  const now = readSwapPage(doc);
  return { ...now, caller: now.step === 'none' ? '' : now.caller || caller };
};
function open(html: string, number = CALLER) {
  screen = html;
  caller = number;
  listener({ type: V360_SWAP_PAGE, page: read() }, { id: 'me', url: 'https://www.view360.safaricom.co.ke/account-overview', tab: { id: 7 } }, vi.fn());
}
const el = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const input = (id: string) => el<HTMLInputElement>(`#inp_${id}`);
const type = (id: string, value: string) => { input(id).value = value; input(id).dispatchEvent(new Event('input', { bubbles: true })); };
const button = () => el('#btnSwap');
const message = () => [...document.querySelectorAll('#msgLine.on .msg-title, #msgLine.on .msg-text')].map(e => e.textContent).filter(Boolean).join(' ');
const actions = () => [...document.querySelectorAll<HTMLElement>('#msgLine .msg-act')];
const chip = (id: string) => el(`.item-row[data-id="${id}"] .chip360`);
const declineLabel = () => el('#btnDecline').textContent!.trim();
const settle = () => new Promise(r => setTimeout(r, 30));
function openType(name: string) {
  el('.type-more').click();
  [...document.querySelectorAll<HTMLElement>('#typeSheet [role="option"]')].find(o => o.title.startsWith(name))!.click();
}
const DETAILS = { sw_callno: `0${CALLER}`, sw_msisdn: `0${LINE}`, sw_name: 'Jane Doe', sw_idnum: '01234567', sw_yob: '1990', sw_simex: SERIAL };

beforeAll(async () => {
  document.body.innerHTML = new DOMParser().parseFromString(readFileSync('src/panel.html', 'utf8'), 'text/html').body.innerHTML;
  Element.prototype.scrollIntoView ??= () => {};
  window.matchMedia ??= vi.fn(() => ({ matches: false, addEventListener: vi.fn(), addListener: vi.fn() })) as never;
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as never;
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText: async () => '', writeText: async (x: string) => { copied = x; } } });
  Object.assign(chrome, { tabs: {
    query: async () => [], onRemoved: { addListener() {} }, onUpdated: { addListener() {} },
    sendMessage: async (_tab: number, c: SwapCommand) => { sent.push(c); react(c); return { ok: true, page: read() }; }
  } });
  Object.assign(chrome.runtime, { id: 'me', onMessage: { addListener: (l: Listener) => { listener = l; } } });
  await import('../../src/panel.js');
  await vi.waitFor(() => expect(input('sw_name')).toBeTruthy(), { timeout: 5000 });
}, 30000);

beforeEach(async () => {
  if (!input('sw_name')) openType('SIM Swap');
  open('');
  el('#btnClear').click();
  await settle();
  open('');
  el('#msgLine .msg-close')?.click();
  sent.length = 0;
  copied = '';
  react = () => {};
  for (const [id, value] of Object.entries(DETAILS)) type(id, value);
});

describe('the Swap button', () => {
  it('is there for SIM Swap only', () => {
    expect([button().hidden, button().textContent, button().classList.contains('go')]).toEqual([false, 'Swap', true]);
    openType('PUK Retrieval');
    expect(button().hidden).toBe(true);
    openType('SIM Swap');
    expect(button().hidden).toBe(false);
  });

  it.each([['sw_callno', '071', 'finish the calling number'], ['sw_msisdn', '071234567', 'finish the line to swap'], ['sw_name', '', 'finish the full names'],
    ['sw_idnum', '', 'finish the ID number'], ['sw_yob', '19', 'finish the year of birth'], ['sw_simex', '89254021', 'SIMEX has 8 of 20 digits'],
    ['sw_msisdn', '0722222222', 'line isn’t the one in 360']])('says why it is grey: %s', async (id, value, why) => {
    type(id, value);
    expect([button().getAttribute('aria-disabled'), message()]).toEqual(['true', '']);
    button().click();
    expect([message(), sent]).toEqual([`Your turn ${why}`, []]);
    type(id, DETAILS[id as keyof typeof DETAILS]);
    expect([button().getAttribute('aria-disabled'), message()]).toEqual(['false', '']);
  });

  it('counts the digits while they are typed, and stays closed once closed', () => {
    type('sw_simex', '89254021');
    button().click();
    type('sw_simex', '892540210');
    expect(message()).toBe('Your turn SIMEX has 9 of 20 digits');
    el('#msgLine .msg-close').click();
    type('sw_simex', '8925402100');
    expect(message()).toBe('');
    button().click();
    expect(message()).toBe('Your turn SIMEX has 10 of 20 digits');
  });

  it('does not start with a detail that failed', () => {
    el('[data-status-btn][data-id="sw_name"]').click();
    button().click();
    expect([message(), sent]).toEqual(['Your turn full names didn’t pass', []]);
  });

  it('fills in the form with the note, and follows what is typed', async () => {
    react = c => { if (c.do === 'open') open(form()); };
    button().click();
    await settle();
    const fills = () => sent.flatMap(c => (c.do === 'fill' ? [c] : []));
    expect(fills()[0]).toMatchObject({ line: LINE, step: 'form', serial: SERIAL });
    expect(fills()[0]!.comments).toContain(SERIAL);
    const next = '89254021000000000002';
    type('sw_simex', next);
    await settle();
    expect(fills().at(-1)!.serial).toBe(next);
    expect(fills().at(-1)!.comments).toContain(next);
    expect(sent.map(c => c.do)).not.toContain('send');
  });
});

describe('what View 360 said', () => {
  it('puts a small tick beside the number that passed', () => {
    open(callerChecks());
    open(lineChecks());
    expect([chip('sw_callno').className, chip('sw_callno').textContent, chip('sw_callno').dataset.tip]).toEqual(['chip360 ok', '360', 'View 360: all 6 checks passed']);
    expect(chip('sw_msisdn').dataset.tip).toBe('View 360: all 11 checks passed');
    type('sw_callno', '0733333333');
    expect(chip('sw_callno').textContent).toBe('Changed');
    expect(chip('sw_callno').hasAttribute('title')).toBe(false);
  });

  it('marks the answers that are ticked there', () => {
    open(answers('M-PESA Details', ['Fuliza Limit:', 'M-PESA Registration Date:']));
    expect([chip('sw_fuliza_limit').textContent, chip('sw_regdate').textContent, chip('sw_mpesa_bal')]).toEqual(['360', '360', null]);
  });

  it.each([['Line Has Not Been Swapped In The Last 72 Hours', 'Swapped <72h', '<72h'], ['Line Has Not Reached Swap Limit For Others', '2 Swaps/24h', '2 swaps']])('picks the reason for: %s', async (check, label, word) => {
    open(callerChecks([check]));
    expect([declineLabel(), message(), chip('sw_callno').textContent, button().textContent, copied]).toEqual([label, 'Decline unless agent line', word, 'Stopped', '']);
    expect(el('#btnDecline').dataset.tip).toBe('Don’t apply to agent lines:\n• Swapped <72h\n• 2 swaps/24h\n• Idle');
    open(lineChecks());
    expect([declineLabel(), message(), el('#btnDecline').dataset.tip]).toEqual(['Decline', '', undefined]);
  });

  it('asks which one, then copies the note like its tile does', async () => {
    open(callerChecks(['Line Is Active']));
    expect([message(), actions().map(a => a.textContent), declineLabel()]).toEqual(['Which one?', ['Not Active', 'Idle'], 'Decline']);
    expect(actions().map(a => a.dataset.tip ?? '')).toEqual(['', 'Don’t apply to agent lines:\n• Swapped <72h\n• 2 swaps/24h\n• Idle']);
    actions()[1]!.click();
    await settle();
    expect([declineLabel(), chip('sw_callno').textContent]).toEqual(['Idle', 'Idle']);
    expect(copied).toMatch(/Declined/);
  });

  it('forgets it with Clear', async () => {
    open(callerChecks(['Line Has Not Been Swapped In The Last 72 Hours']));
    open('');
    await new Promise(r => setTimeout(r, 1300));
    el('#btnClear').click();
    await settle();
    expect([declineLabel(), chip('sw_callno'), message().includes('agent line'), button().textContent]).toEqual(['Decline', null, false, 'Swap']);
  });
});

describe('the setting', () => {
  it('is off, and is kept once turned on', async () => {
    el('#menuItemSettings').click();
    const box = el<HTMLInputElement>('#chkSendSwap');
    expect(box.checked).toBe(false);
    box.click();
    await settle();
    expect((await chrome.storage.local.get('vpad.settings'))['vpad.settings'].sendSwaps).toBe(true);
    box.click();
  });
});

describe('tooltips', () => {
  it('shows the notepad’s own instead of the browser’s, and puts the title back', async () => {
    const paste = el('.paste-btn');
    const { title } = paste;
    paste.dispatchEvent(new Event('pointerover', { bubbles: true }));
    expect([title !== '', paste.hasAttribute('title')]).toEqual([true, false]);
    await vi.waitFor(() => expect(el('.tile-tip').textContent).toBe(title));
    document.body.dispatchEvent(new Event('pointerover', { bubbles: true }));
    expect(paste.title).toBe(title);
    await vi.waitFor(() => expect(el('.tile-tip')).toBeNull());
  });
});

describe('the swap rules in the config', () => {
  it('only name fields and reasons that exist', () => {
    const { view360Swap: swap, types } = config;
    const t = types.find(x => x.id === swap.type)!;
    const has = (id: string) => [...t.required, ...t.optional].some(f => f.id === id);
    const ids = [swap.caller, swap.line, swap.serial, ...swap.needs.map(n => n.id), ...swap.notForAgents.ids,
      ...Object.values(swap.reasons).flatMap(side => Object.values(side).flat())];
    expect(ids.filter(id => !has(id))).toEqual([]);
  });

  it('does not take the calling screen for a result', () => {
    open(calling(CALLER));
    expect([chip('sw_callno'), message()]).toEqual([null, '']);
  });
});
