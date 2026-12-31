import { readFileSync } from 'node:fs';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import config from '../../src/safaricom-vetting-config.json';
import { V360_CALLER } from '../../src/lib/caller.js';
import { V360_SWAP_PAGE, readSwapPage, type SwapCommand, type SwapPage } from '../../src/lib/swap-page.js';
import { CALLER, LINE, SERIAL, answers, callerChecks, calling, form, lineChecks, page, received, result } from './swap-screens.js';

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
const card = () => el('#commentCard');
/** It takes no clicks at first. */
const cardReady = () => new Promise(r => setTimeout(r, 420));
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

describe('a new caller after a swap', () => {
  let call = 0;
  const calls = (number: string) => { listener({ type: V360_CALLER, number, call: `c${++call}` }, { id: 'me', url: 'https://www.view360.safaricom.co.ke/home', tab: { id: 7 } }, vi.fn()); };
  /** View 360 left the customer of the last test. */
  beforeEach(async () => {
    screen = '';
    listener({ type: V360_SWAP_PAGE, page: { ...read(), line: '' } }, { id: 'me', url: 'https://www.view360.safaricom.co.ke/home', tab: { id: 7 } }, vi.fn());
    await new Promise(r => setTimeout(r, 1300));
    for (const id of Object.keys(DETAILS)) type(id, '');
    open('');
  });
  /** The form is filled in and sent in View 360, which then says `end`. */
  const send = async (end = result()) => {
    calls(CALLER);
    for (const [id, value] of Object.entries(DETAILS)) type(id, value);
    let comments = '', serial = '';
    react = c => { if (c.do === 'fill') { comments = c.comments; serial = c.serial; } };
    open(form());
    button().click();
    await settle();
    expect(comments).toContain('Name: Jane Doe');
    const box = document.createElement('div');
    box.innerHTML = form();
    box.querySelector('input')!.setAttribute('value', serial);
    open(box.innerHTML);
    await settle();
    open(received());
    await settle();
    if (end) open(end);
    await settle();
  };
  it('clears the form without a copy, and still offers Home', async () => {
    await send();
    expect([button().textContent, el('#swapDone').textContent, el('#swapDone').hidden]).toEqual(['Home', 'Swapped', false]);
    calls('799999999');
    expect([message(), actions().map(a => a.textContent), input('sw_name').value]).toEqual(['Cleared for the new caller', ['Undo'], '']);
    expect([copied, el('#swapDone').hidden, button().textContent]).toEqual(['', true, 'Home']);
    await new Promise(r => setTimeout(r, 620));
    button().click();
    await settle();
    expect(sent.at(-1)).toMatchObject({ do: 'home', line: LINE });
  });
  it('clears it once the swap is done, when the next call came first', async () => {
    await send('');
    calls('799999999');
    expect([message(), input('sw_name').value]).toEqual(['Last SIM Swap not copied', DETAILS.sw_name]);
    open(result());
    await settle();
    expect([message(), input('sw_name').value]).toEqual(['Cleared for the new caller', '']);
    actions().at(-1)!.click();
    expect(input('sw_name').value).toBe(DETAILS.sw_name);
  });
  it('keeps a note that was changed after the swap', async () => {
    await send();
    type('sw_name', 'Janet Doe');
    calls('799999999');
    expect([message(), input('sw_name').value]).toEqual(['Recopy last SIM Swap', 'Janet Doe']);
  });
  it('keeps a form that was not swapped', async () => {
    await send(result('SIM Swap request failed', 'Failed'));
    calls('799999999');
    expect(input('sw_name').value).toBe(DETAILS.sw_name);
  });
});

describe('a Key Comment', () => {
  const show = async (number: string) => {
    open(calling());
    open(callerChecks([], false, `KYC response: Updated successfully for ${number}***490`));
    button().click();
    await settle();
  };
  /** Only the first half second ignores a click. */
  const stop = async () => {
    await new Promise(r => setTimeout(r, 520));
    button().click();
    expect(button().textContent).toBe('Swap');
  };
  const routine = () => [...document.querySelectorAll('#routineList .routine-row')];

  it('has a card of its own, and one that was silenced still shows without being asked about', async () => {
    await show('123456');
    expect([card().hidden, el('#commentWho').textContent, el('#commentText').textContent, message()])
      .toEqual([false, `Calling Number · 0${CALLER}`.replace(/(\d{4})(\d{3})(\d{3})$/, '$1 $2 $3'), 'KYC response: Updated successfully for 123456***490', '']);
    el('#commentQuiet').click();
    // A click that was on its way when the card came does not answer it.
    el('#commentGo').click();
    expect(card().hidden).toBe(false);
    await cardReady();
    el('#commentGo').click();
    await settle();
    expect([card().hidden, message(), chip('sw_callno').textContent]).toEqual([true, '', 'Comment']);
    await stop();
    open('');
    el('#btnClear').click();
    await settle();
    for (const [id, value] of Object.entries(DETAILS)) type(id, value);
    await show('99');
    expect([button().textContent, card().hidden, message()]).toEqual(['Stop', true, 'Key Comment · Calling Number KYC response: Updated successfully for 99***490']);
    expect([chip('sw_callno').textContent, chip('sw_callno').dataset.tip]).toEqual(['Comment', expect.stringMatching(/^Key Comment: KYC response: Updated successfully for 99\*\*\*490\nView 360: all \d+ checks passed$/)]);
    el('#menuItemSettings').click();
    expect([el('#routineBox').hidden, routine().map(r => r.textContent)]).toEqual([false, ['KYC response: Updated successfully for …']]);
    routine()[0]!.querySelector('button')!.click();
    expect([el('#routineBox').hidden, routine()]).toEqual([true, []]);
    el('#btnBackSettings').click();
    await stop();
  });
});

describe('Decline on a Key Comment', () => {
  const tiles = () => [...document.querySelectorAll<HTMLElement>('#declinePanel [data-reason]')];
  const decline = async () => {
    open(callerChecks([], false, 'Irregular calls to China visit RC'));
    button().click();
    await settle();
    await cardReady();
    // The clock stands still while the reasons open, however busy the computer is.
    const clock = vi.spyOn(performance, 'now').mockReturnValue(performance.now());
    el('#commentDecline').click();
    await settle();
    expect(card().hidden).toBe(true);
    return clock;
  };
  it('opens the reasons, and the one that is picked is copied', async () => {
    const clock = await decline();
    expect([el('#declineScrim').hidden, button().textContent, sent.some(c => c.do === 'proceed')]).toEqual([false, 'Swap', false]);
    const pick = () => tiles().find(t => t.textContent === 'Fraud Location')!.click();
    // The second half of a double click picks nothing.
    pick();
    clock.mockRestore();
    await new Promise(r => setTimeout(r, 420));
    expect([el('#declineScrim').hidden, copied]).toEqual([false, '']);
    pick();
    await new Promise(r => setTimeout(r, 400));
    expect([el('#declineScrim').hidden, copied.split('\n')[0]]).toEqual([true, expect.stringContaining('Swap: Declined')]);
  });
  it('leaves Swap ready when no reason is picked', async () => {
    (await decline()).mockRestore();
    el('#btnDecline').click();
    await new Promise(r => setTimeout(r, 400));
    expect([el('#declineScrim').hidden, button().textContent, button().classList.contains('go'), copied]).toEqual([true, 'Swap', true, '']);
  });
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
    ['sw_idnum', '', 'finish the ID number'], ['sw_yob', '19', 'finish the year of birth'],
    ['sw_msisdn', '0722222222', 'line isn’t the one in 360']])('says why it is grey: %s', async (id, value, why) => {
    type(id, value);
    expect([button().getAttribute('aria-disabled'), message()]).toEqual(['true', '']);
    button().click();
    expect([message(), sent]).toEqual([`Your turn ${why}`, []]);
    type(id, DETAILS[id as keyof typeof DETAILS]);
    expect([button().getAttribute('aria-disabled'), message()]).toEqual(['false', '']);
  });

  it('does not start with a detail that failed', () => {
    el('[data-status-btn][data-id="sw_name"]').click();
    button().click();
    expect([message(), sent]).toEqual(['Your turn full names didn’t pass', []]);
  });

  it('starts without the serial number, and fills in the form as it is typed', async () => {
    open(form());
    type('sw_simex', '');
    expect(button().getAttribute('aria-disabled')).toBe('false');
    button().click();
    await settle();
    expect([button().textContent, button().getAttribute('aria-disabled'), message()]).toEqual(['Send swap', 'true', 'Your turn type the SIMEX serial']);
    type('sw_simex', '892540210');
    expect(message()).toBe('Your turn SIMEX has 9 of 20 digits');
    // Once closed it stays closed, until the button is clicked.
    el('#msgLine .msg-close').click();
    type('sw_simex', '8925402100');
    expect(message()).toBe('');
    button().click();
    expect(message()).toBe('Your turn SIMEX has 10 of 20 digits');
    const fills = () => sent.flatMap(c => (c.do === 'fill' ? [c] : []));
    for (const serial of [SERIAL, '89254021000000000002']) {
      type('sw_simex', serial);
      await settle();
      expect(fills().at(-1)).toMatchObject({ line: LINE, step: 'form', serial });
      expect(fills().at(-1)!.comments).toContain(serial);
    }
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

  it('tells an inactive line that can be resumed from one that is pooled', async () => {
    open(lineChecks(['Line Is Active']));
    expect([message(), actions().map(a => a.textContent), declineLabel(), copied]).toEqual(['Check IN DATA', ['Pooled'], 'Decline', '']);
    expect(chip('sw_msisdn').dataset.tip).toMatch(/Expired: vet, resume \(Life Cycle Resume\), then swap\n.*\n.*fraud: don’t resume/);
    actions()[0]!.click();
    await settle();
    expect([declineLabel(), chip('sw_msisdn').textContent]).toEqual(['Pooled', 'Pooled']);
    expect(copied).toMatch(/Declined, line to swap pooled, visit RC/);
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
