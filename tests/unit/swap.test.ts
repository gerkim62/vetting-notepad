import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { V360_HELLO } from '../../src/lib/caller.js';
import { BETWEEN_MS, HOLD_MS, HOME_AFTER_MS, LEFTOVER_MS, SEE_MS, SEND_AFTER_MS, STATUS_LIMIT_MS, STEP_LIMIT_MS, SwapRun, type SwapNotes, type SwapRules, type SwapView } from '../../src/lib/swap-run.js';
import { V360_SWAP_DO, V360_SWAP_PAGE, commentWords, isSameComment, isSwapPage, readSwapPage, type SwapCommand, type SwapReply } from '../../src/lib/swap-page.js';
import { BETWEEN, CALLER, LINE, SERIAL, WHITELISTED, techError, answers, callerChecks, calling, fakeView360, form, lineChecks, page, received, result, type Fake } from './swap-screens.js';

/** The page's script and the notepad's side, talking to each other as in Chrome, on a made-up View 360. */
type Listener = (m: unknown, s: { id: string }, r: (x: unknown) => void) => unknown;
let listener: Listener;
let run: SwapRun;
let notes: SwapNotes | null;
let view: SwapView | null;
let auto = false;
let isOpen = true;
let page360: Fake;
const commands: SwapCommand[] = [];
const picked = vi.fn();
let counted: string[] = [];
let routine: string[] = [];
const swapped = vi.fn();
const push = vi.fn();
/** Everything but the clicks. */
const events = () => counted.filter(c => !c.startsWith('clicks'));
const reason = (id: string, name: string, notForAgents = false) => ({ id, name, notForAgents });
const RULES: SwapRules = {
  caller: { recent: [reason('r72', 'Swapped <72h', true)], limit: [reason('r2', '2 Swaps/24h', true)], active: [reason('off', 'Not Active'), reason('idle', 'Idle', true)], fraud: [reason('fraud', 'Fraud Location')] },
  line: { golden: [reason('gold', 'Golden Number')], active: [reason('pool', 'Pooled')], whitelist: [reason('white', 'Whitelisted')] },
  fixable: { active: { title: 'Check IN DATA', tip: 'What to do' } }
};
const RECENT = 'Line Has Not Been Swapped In The Last 72 Hours', ACTIVE = 'Line Is Active', ALERT = 'Customer Is Not High Alert', FRAUD = 'Line Is Not In Fraud Location';

const ask = (c: unknown) => new Promise<SwapReply>(resolve => { listener(c, { id: 'me' }, r => resolve(r as SwapReply)); });
const wait = (ms = 3000) => vi.advanceTimersByTimeAsync(ms);
/** Home takes the place of the button once it is swapped, for as long as View 360 shows the customer. */
const button = () => view!.button.done ?? view!.button.label;
const says = () => (view?.say ? `${view.say.title} ${view.say.text}`.trim() : '');
const chip = (key: string) => (view!.chips[key] ? `${view!.chips[key].kind} ${view!.chips[key].word}`.trim() : '');
const change = (o: Partial<SwapNotes>) => { notes = { ...notes!, ...o }; run.update(); };
const press = async (ms = 5000) => { run.press(); await wait(ms); };
const box = (name: string) => document.querySelector<HTMLInputElement>(`[role="dialog"] [name="${name}"]`)!;
const clickIn = (name: string) => [...document.querySelectorAll<HTMLElement>('[role="dialog"] button, [role="dialog"] [role="button"]')].find(b => b.textContent!.trim() === name)!.click();
const tickRow = (name: string) => [...document.querySelectorAll('.row')].find(r => r.textContent!.includes(name))!.querySelector<HTMLElement>('button:last-of-type')!.click();
const typeIn = (name: string, value: string) => { box(name).value = value; box(name).dispatchEvent(new Event('input', { bubbles: true })); };
const passed = (text: string) => ({ text, passed: true }), empty = { text: '', passed: false };

beforeAll(async () => {
  vi.useFakeTimers();
  Object.assign(chrome.runtime, {
    id: 'me', onMessage: { addListener: (l: Listener) => { listener = l; } },
    sendMessage: async (m: unknown) => {
      if (!isOpen) throw new Error('closed');
      if (isSwapPage(m)) run.report(1, structuredClone(m.page));
      return { ok: true, number: '' };
    }
  });
  window.matchMedia ??= vi.fn(() => ({ matches: false })) as never;
  Object.assign(window, { next: { router: { push } } });
  await import('../../src/content/view360.js');
  await import('../../src/content/home.js');
});
beforeEach(async () => {
  document.body.innerHTML = '';
  await wait();
  isOpen = true;
  auto = false;
  routine = [];
  // What an earlier test left waiting must not reach this one.
  vi.clearAllTimers();
  view = null;
  commands.length = 0;
  counted = [];
  notes = {
    caller: CALLER, line: LINE, serial: SERIAL, todo: '', note: `Swap: vetted\nSIMEX ${SERIAL}`, declined: '',
    answers: { airtimeBalance: passed('20'), mpesaBalance: passed('1150'), fulizaLimit: empty, mshwariLimit: empty, kcbLimit: empty, mpesaRegDate: empty }
  };
  run = new SwapRun({
    notes: () => notes, rules: () => RULES, sendsByItself: () => auto,
    isRoutine: c => routine.some(r => isSameComment(r, c)), markRoutine: c => { routine.push(commentWords(c)); },
    send: async (_tab, c) => { commands.push(c); return ask(c); },
    show: v => { view = v; },
    fill: (key, text) => { notes!.answers[key] = passed(text); },
    swapped,
    decline: id => { picked(id); notes!.declined = id; run.update(); },
    undecline: () => { notes!.declined = ''; run.update(); },
    count: (what, step) => { counted.push(`${what} ${step}`); }
  });
  picked.mockClear();
  swapped.mockClear();
  push.mockReset().mockImplementation((path: string) => { history.pushState({}, '', path); document.getElementById('root')!.innerHTML = '<p>Home</p>'; });
  history.replaceState({}, '', '/account-overview');
  page360 = fakeView360();
  await wait(1000);
});

describe('Home after a swap', () => {
  const swap = async () => { auto = true; await press(30_000); commands.length = 0; page360.clicks.length = 0; };
  it('closes the result, opens Home without loading the page again, and is gone after that', async () => {
    await swap();
    expect(view!.button).toEqual({ label: 'Home', look: 'go', done: 'Swapped' });
    await press();
    expect([page360.clicks, push.mock.calls, location.pathname]).toEqual([['Close'], [['/home']], '/home']);
    expect(view!.button).toEqual({ label: 'Swapped', look: 'done' });
    expect(events()).toContain('home result');
  });
  it('can be clicked in View 360 too, beside Close', async () => {
    await swap();
    const names = () => [...document.querySelectorAll('[role="dialog"] button')].map(b => b.textContent);
    expect(names()).toEqual(['', 'Close', 'Home']);
    clickIn('Home');
    await wait();
    expect([page360.clicks, push.mock.calls, location.pathname]).toEqual([['Home', 'Close'], [['/home']], '/home']);
    expect(view!.button).toEqual({ label: 'Swapped', look: 'done' });
  });
  it('is only added to View 360 once the swap is done', async () => {
    page360.result = () => result('SIM Swap request is not successful', 'Failed');
    await swap();
    expect([document.querySelector('[role="dialog"]')?.textContent?.includes('not successful'), document.getElementById('vpad-go-home')]).toEqual([true, null]);
    page360.show(result());
    await wait();
    expect(document.getElementById('vpad-go-home')?.textContent).toBe('Home');
    page360.show(received());
    await wait();
    expect(document.getElementById('vpad-go-home')).toBeNull();
  });
  it('works as well once the result was closed', async () => {
    await swap();
    clickIn('Close');
    await wait();
    expect(view!.button.label).toBe('Home');
    await press();
    expect(location.pathname).toBe('/home');
  });
  it('is there after a swap that was sent by hand', async () => {
    await press(20_000);
    clickIn('Proceed');
    await wait();
    clickIn('PROCEED');
    await wait();
    expect(view!.button.done).toBe('Swapped');
  });
  it('does not take a click that was meant for the button before', async () => {
    await press(20_000);
    run.press();
    while (!view!.button.done) await wait(20);
    await wait(HOME_AFTER_MS - 100);
    run.press();
    await wait();
    expect(push).not.toHaveBeenCalled();
  });
  it('stays for the next caller until View 360 moves on, without saying that this one is swapped', async () => {
    await swap();
    clickIn('Close');
    await wait();
    expect(Object.keys(view!.chips)).not.toEqual([]);
    change({ caller: '799999999', line: '', serial: '' });
    expect(view!.button).toEqual({ label: 'Home', look: 'go' });
    expect(view!.chips).toEqual({});
    page360 = fakeView360({ line: '722222222' });
    await wait();
    change({ line: '722222222', serial: SERIAL });
    expect(view!.button).toEqual({ label: 'Swap', look: 'go' });
  });
  it('leaves any other window alone, and says so', async () => {
    await swap();
    clickIn('Close');
    await wait();
    page360.show('<div role="dialog"><p>Enter Interaction</p><button>Cancel</button></div>');
    run.press();
    await wait(5000);
    expect([push.mock.calls.length, page360.clicks.filter(c => c !== 'Close')]).toEqual([0, []]);
  });
  it('is not offered before it is swapped, or when it was refused', async () => {
    page360.result = () => result('SIM Swap request failed', 'Failed');
    await swap();
    expect(view!.button.done).toBeUndefined();
    expect(swapped).not.toHaveBeenCalled();
  });
});

describe('a note that is already in View 360', () => {
  it('is told about once, when View 360 says that it is swapped', async () => {
    await press(20_000);
    expect(swapped).not.toHaveBeenCalled();
    await press(20_000);
    expect(swapped.mock.calls).toEqual([[notes!.note]]);
  });
  it('is told about when the agent sent the form that was filled in for them', async () => {
    await press(20_000);
    clickIn('Proceed');
    await wait();
    clickIn('PROCEED');
    await wait();
    expect(swapped.mock.calls).toEqual([[notes!.note]]);
  });
});

describe('what is counted', () => {
  it('counts the start, each click in View 360, the sending and the end', async () => {
    await press(20_000);
    expect(events()).toEqual(['started none']);
    const before = counted.length;
    change({ note: 'Another note' });
    await wait();
    expect(counted).toHaveLength(before);
    await press(20_000);
    expect(events()).toEqual(['started none', 'sent form', 'swapped result']);
    // One for each command, less the first time the form was filled in twice.
    expect(counted.length - events().length).toBe(commands.length - commands.filter(c => c.do === 'fill').length + 1);
  });
  it('tells a swap that was sent by itself', async () => {
    auto = true;
    await press(30_000);
    expect(events()).toEqual(['started none', 'sentAuto form', 'swapped result']);
  });
  it('counts what it waited for, and Stop', async () => {
    notes!.answers = { ...notes!.answers, airtimeBalance: empty };
    await press(20_000);
    expect(events()).toEqual(['started none', 'waited answers']);
    await press();
    expect(events()).toEqual(['started none', 'waited answers', 'stopped answers']);
  });
  it('counts a swap that the agent sent by hand, but not its end', async () => {
    await press(20_000);
    clickIn('Proceed');
    await wait(20_000);
    expect(events()).toContain('byHand received');
    expect(events().filter(e => /^(sent|swapped|unsure)/.test(e))).toEqual([]);
  });
});

describe('a swap where everything passes', () => {
  it('goes from the tile to the filled form in one click, and sends nothing yet', async () => {
    expect([button(), view!.button.look]).toEqual(['Swap', 'go']);
    await press();
    expect([box('imsiSerial').value, box('comments').value]).toEqual([SERIAL, notes!.note]);
    expect([button(), view!.button.look, says()]).toEqual(['Send swap', 'go', 'Your turn check, then Send swap']);
    expect([chip('caller'), chip('line'), chip('airtimeBalance'), chip('mpesaBalance')]).toEqual(['ok', 'ok', 'ok', 'ok']);
    expect(page360.sends).toEqual([]);
    expect(page360.clicks).toEqual(['tile', 'PROCEED', 'PROCEED', 'PROCEED', 'GSM Details', 'icon', 'M-PESA Details', 'icon', 'Proceed']);
  });

  it('sends once on Send swap, and says Swapped only after View 360 does', async () => {
    await press();
    page360.delay = 2000;
    run.press();
    run.press();
    await wait(500);
    expect(button()).toBe('Sending…');
    await wait(2500);
    expect(button()).toBe('Checking…');
    await wait(3000);
    expect([button(), says()]).toEqual(['Swapped', '']);
    expect(page360.sends).toEqual([{ serial: SERIAL, comments: notes!.note, caller: CALLER }]);
    clickIn('Close');
    await press();
    await press();
    expect([button(), says(), page360.sends.length]).toEqual(['Swapped', 'Done this swap was sent', 1]);
    change({ line: '722222222', serial: '89254021' });
    expect(button()).toBe('Swap');
  });

  it('shows Checking on the number that View 360 is looking at', async () => {
    page360.delay = 2000;
    await press(1000);
    expect([button(), chip('caller'), chip('line')]).toEqual(['Stop', 'load Checking', '']);
    await wait(2000);
    expect([chip('caller'), chip('line')]).toEqual(['ok', 'load Checking']);
  });

  it('goes on from the screen that the agent reached by hand', async () => {
    (document.querySelector('#tile img') as HTMLElement).click();
    typeIn('calling_number', CALLER);
    clickIn('PROCEED');
    await wait();
    expect([button(), chip('caller')]).toEqual(['Swap', 'ok']);
    await press();
    expect(button()).toBe('Send swap');
    expect(page360.clicks.filter(c => c === 'tile')).toHaveLength(1);
  });

  it('is off for other types', async () => {
    notes = null;
    run.update();
    expect(view).toBeNull();
    run.press();
    await wait();
    expect(commands).toEqual([]);
  });
});

describe('a Key Comment above the checks', () => {
  const CHINA = 'Irregular calls to China visit RC for ownership verification. CEE unbar on successful verification.';
  const IPRS = (n: string) => `IPRS Check response: Updated successfully. for ${n}***490`;

  it('waits with the whole comment, and Continue goes on without sending by itself', async () => {
    auto = true;
    page360.callerComment = CHINA;
    await press(60_000);
    expect([button(), says(), view!.say!.comment, chip('caller')]).toEqual(['Stop', `Key Comment ${CHINA}`, { side: 'caller', number: CALLER }, 'warn Comment']);
    expect(view!.chips.caller!.tip).toMatch(new RegExp(`^Key Comment: ${CHINA}\nView 360: all \\d+ checks passed$`));
    expect([page360.clicks, events()]).toEqual([['tile', 'PROCEED'], ['started none', 'comment callerChecks']]);
    run.carryOn();
    await wait(20_000);
    expect([button(), says(), page360.sends, routine]).toEqual(['Send swap', 'Your turn check, then Send swap', [], []]);
  });

  it('clicks nothing more after Decline, and asks again if the agent swaps after all', async () => {
    page360.callerComment = CHINA;
    await press();
    const before = page360.clicks.length;
    run.declineComment();
    await wait(20_000);
    expect([button(), says(), page360.clicks.length, routine]).toEqual(['Swap', '', before, []]);
    expect(events()).toEqual(['started none', 'comment callerChecks', 'stopped callerChecks']);
    await press();
    expect([button(), says()]).toEqual(['Stop', `Key Comment ${CHINA}`]);
  });

  it('stops for it again on the next swap', async () => {
    page360.callerComment = CHINA;
    await press();
    run.carryOn();
    await wait(10_000);
    clickIn('Back');
    page360.close();
    await wait();
    await press(10_000);
    expect(says()).toBe(`Key Comment ${CHINA}`);
  });

  it('never asks again about a silenced one, whatever its numbers, but shows it, and never sends it by itself', async () => {
    auto = true;
    page360.lineComment = IPRS('123456');
    await press(20_000);
    expect([says(), chip('line')]).toEqual([`Key Comment ${IPRS('123456')}`, 'warn Comment']);
    run.carryOn(true);
    await wait(30_000);
    expect([button(), page360.sends.length, routine, view!.silenced]).toEqual(['Send swap', 0, ['IPRS Check response: Updated successfully. for …'], []]);
    run.press();
    await wait(20_000);
    expect(page360.sends.length).toBe(1);
    clickIn('Close');
    await wait();
    change({ serial: '89254021000000000002' });
    page360.lineComment = IPRS('98765');
    await press(40_000);
    expect([button(), page360.sends.length, events().filter(e => e.startsWith('comment'))]).toEqual(['Send swap', 1, ['comment lineChecks']]);
    expect([view!.silenced, view!.say, chip('line')]).toEqual([[{ side: 'line', text: IPRS('98765') }], null, 'warn Comment']);
    expect(view!.chips.line!.tip).toContain(IPRS('98765'));
    run.press();
    await wait(20_000);
    expect([page360.sends.length, view!.silenced, chip('line')]).toEqual([2, [], 'warn Comment']);
  });

  it('never sends by itself when a silenced comment is there, and says both when both numbers have one', async () => {
    auto = true;
    routine = [commentWords(IPRS('1')), commentWords(CHINA)];
    page360.callerComment = CHINA;
    page360.lineComment = IPRS('123456');
    await press(60_000);
    expect([button(), page360.sends, says(), view!.silenced]).toEqual(['Send swap', [], '', [{ side: 'caller', text: CHINA }, { side: 'line', text: IPRS('123456') }]]);
    change({ serial: '8925' });
    expect(says()).toBe('Your turn SIMEX has 4 of 20 digits');
  });

  it('stops when a word is different', async () => {
    routine = [commentWords(IPRS('123456'))];
    page360.lineComment = 'IPRS Check response: Update failed. for 123456***490';
    await press(20_000);
    expect(says()).toContain('Key Comment IPRS Check response: Update failed.');
  });

  it('asks about each number’s own comment', async () => {
    page360.callerComment = CHINA;
    page360.lineComment = 'Customer reported a lost phone.';
    await press();
    run.carryOn();
    await wait(10_000);
    expect(says()).toBe('Key Comment Customer reported a lost phone.');
    run.carryOn();
    await wait(10_000);
    expect([button(), chip('caller'), chip('line')]).toEqual(['Send swap', 'warn Comment', 'warn Comment']);
  });

  it('goes on when the agent clicks PROCEED in View 360, and does not send by itself', async () => {
    auto = true;
    page360.callerComment = CHINA;
    await press();
    clickIn('PROCEED');
    await wait(20_000);
    expect([button(), page360.sends]).toEqual(['Send swap', []]);
  });

  it('can be stopped there, and asks again on Swap', async () => {
    page360.callerComment = CHINA;
    await press();
    run.press();
    expect([button(), says()]).toEqual(['Swap', 'Stopped nothing was sent']);
    await press(60_000);
    expect([button(), says()]).toEqual(['Stop', `Key Comment ${CHINA}`]);
  });

  it('asks once about a barred line, not again for a comment that only says so', async () => {
    page360 = fakeView360({ status: 'Call Barring' });
    page360.lineFailed = [ACTIVE];
    page360.lineComment = 'SIM SWAP Lost Phone- Subscriber barred';
    await wait();
    run.carryOn();
    await press(20_000);
    expect(button()).toBe('Send swap');
  });

  it('still asks when the comment of a barred line says more', async () => {
    page360 = fakeView360({ status: 'Call Barring' });
    page360.lineComment = 'Subscriber barred for fraud. Visit RC';
    await wait();
    run.carryOn();
    await press(20_000);
    expect(says()).toBe('Key Comment Subscriber barred for fraud. Visit RC');
  });

  it('is not taken for a check, and a failed check comes first', async () => {
    page360.lineComment = 'Line was whitelisted, roaming and golden';
    page360.lineFailed = ['Number Is Not Golden'];
    await press(20_000);
    expect([says(), chip('line')]).toEqual(['Decline then click Copy', 'bad Golden']);
  });
});

describe('a whitelisted number', () => {
  it('picks the reason, and does not count it as sent by hand', async () => {
    page360.whitelisted = true;
    await press(LEFTOVER_MS + 1000);
    expect([button(), says(), chip('line'), picked.mock.calls]).toEqual(['Stopped', 'Decline then click Copy', 'bad Whitelist', [['white']]]);
    expect(events()).toEqual(['started none', 'failed result']);
    clickIn('Close');
    await wait(60_000);
    expect([button(), says(), notes!.declined]).toEqual(['Stopped', 'Decline then click Copy', 'white']);
    change({ line: '722222222', declined: '' });
    expect([chip('line'), says()]).toEqual(['', '']);
  });

  it('does the same when the agent opened the pop-up', async () => {
    page360.show(WHITELISTED);
    await wait();
    expect([says(), notes!.declined, events()]).toEqual(['Decline then click Copy', 'white', []]);
  });

  it('is not picked when that window is only left from an earlier customer', async () => {
    page360.between = { tile: WHITELISTED, checks: BETWEEN.checks };
    await press(20_000);
    expect([button(), picked.mock.calls]).toEqual(['Send swap', []]);
  });

  it('shows what View 360 says when it comes after the calling number', async () => {
    page360.delay = 1e9;
    await press();
    page360.show(WHITELISTED);
    await wait();
    expect([button(), notes!.declined]).toEqual(['Swap', '']);
    expect(says()).toMatch(/^View 360 Failed: This number is in the SIM SWAP whitelist/);
  });
});

describe('its pace', () => {
  it('leaves each result and tick on screen for a moment, and adds little in all', async () => {
    const at: [string, number][] = [];
    const push = page360.clicks.push.bind(page360.clicks);
    page360.clicks.push = (...names) => { at.push([names[0]!, Date.now()]); return push(...names); };
    page360.delay = 0;
    const start = Date.now();
    await press(10_000);
    expect(button()).toBe('Send swap');
    const gap = (i: number) => at[i]![1] - at[i - 1]![1];
    // PROCEED on both results, then each tick, then Proceed.
    for (const i of [2, 3, 4, 6, 8]) expect([at[i]![0], gap(i) >= SEE_MS]).toEqual([at[i]![0], true]);
    expect(at.at(-1)![1] - start).toBeLessThan(3500);
  });

  it('can be stopped before it sends by itself', async () => {
    auto = true;
    run.press();
    for (let i = 0; i < 200 && says() !== 'Sending Stop to check it first'; i++) await wait(50);
    expect([button(), view!.button.look, says(), page360.sends]).toEqual(['Stop', 'stop', 'Sending Stop to check it first', []]);
    await wait(HOLD_MS / 2);
    run.press();
    run.press();
    await wait(10_000);
    expect([button(), says(), page360.sends, events()]).toEqual(['Send swap', 'Your turn check, then Send swap', [], ['started none', 'stopped form']]);
    await press(20_000);
    expect([button(), page360.sends.length]).toEqual(['Swapped', 1]);
  });

  it('does not send by itself when the serial number changes while it waits', async () => {
    auto = true;
    run.press();
    for (let i = 0; i < 200 && says() !== 'Sending Stop to check it first'; i++) await wait(50);
    change({ serial: '89254021000000000002' });
    await wait(10_000);
    expect([button(), page360.sends]).toEqual(['Send swap', []]);
  });
});

describe('windows that View 360 shows in between', () => {
  beforeEach(() => { page360.between = { ...BETWEEN }; page360.delay = 1200; });

  it('goes to the filled form in one click, and does not read them as a result', async () => {
    await press(500);
    expect([button(), chip('line'), picked.mock.calls]).toEqual(['Stop', '', []]);
    await wait(1200);
    expect([button(), chip('caller')]).toEqual(['Stop', 'load Checking']);
    await wait(20_000);
    expect([button(), says(), chip('caller'), chip('line')]).toEqual(['Send swap', 'Your turn check, then Send swap', 'ok', 'ok']);
    expect(events()).toEqual(['started none']);
  });

  it('waits for checks that take half a minute', async () => {
    await press(500);
    page360.delay = 30_000;
    await wait(70_000);
    expect(button()).toBe('Send swap');
  });

  it('gives up on a window that stays, and clicks nothing in it', async () => {
    page360.between!.checks = lineChecks().replace(/Results|Checks passed:/g, '');
    await press(500);
    page360.delay = 600_000;
    await wait(1500);
    const clicks = page360.clicks.length;
    expect(button()).toBe('Stop');
    await wait(BETWEEN_MS);
    expect([button(), says(), page360.clicks.length]).toEqual(['Swap', 'Your turn check View 360', clicks]);
    expect(events()).toEqual(['started none', 'left other']);
  });

  it.each([['calling number', 1700], ['line', 3000]])('does not take an error during the checks of the %s for a swap that was sent', async (_, at) => {
    await press(at);
    page360.show(techError());
    await wait(200);
    expect([button(), view!.button.look, says()]).toEqual(['Swap', '', '360 failed close it, then Swap']);
    expect(events().filter(e => /byHand|refused/.test(e))).toEqual([]);
    clickIn('Close');
    await wait();
    expect([button(), view!.button.look, says()]).toEqual(['Swap', 'go', '']);
    await press(20_000);
    expect(button()).toBe('Send swap');
  });

  it('starts again right after the error was closed', async () => {
    const { show } = page360;
    await press(1700);
    page360.show = () => { page360.show = show; show(techError()); };
    await wait(1500);
    clickIn('Close');
    await wait(200);
    expect(view!.button.look).toBe('go');
    await press(20_000);
    expect([button(), events()]).toEqual(['Send swap', ['started none', 'left result', 'started none']]);
  });

  it('can be stopped while it waits', async () => {
    await press(500);
    page360.delay = 600_000;
    await wait(5000);
    await press(100);
    expect([button(), events()]).toEqual(['Swap', ['started none', 'stopped calling']]);
  });
});

describe('before it starts', () => {
  it.each([
    [{ todo: 'finish the full names' }, 'Your turn finish the full names'],
    [{ line: '722222222' }, 'Your turn line isn’t the one in 360'],
    [{ declined: 'fraud' }, 'Your turn a decline reason is picked']
  ])('is grey and says why on a click: %o', async (o, why) => {
    change(o);
    expect([view!.button.look, says()]).toEqual(['', '']);
    await press();
    expect([button(), says(), commands]).toEqual(['Swap', why, []]);
    change({ todo: '', line: LINE, declined: '' });
    expect([view!.button.look, says()]).toEqual(['go', '']);
  });

  it('says what is missing after an earlier one was stopped', async () => {
    page360.delay = 1e9;
    await press();
    run.press();
    page360.close();
    await wait();
    change({ todo: 'finish the full names' });
    run.press();
    expect(says()).toBe('Your turn finish the full names');
  });

  it('asks about a barred line first, and then never sends it by itself', async () => {
    page360 = fakeView360({ status: 'Call Barring' });
    page360.lineFailed = [ACTIVE];
    auto = true;
    await wait();
    expect([view!.button.look, says(), chip('line')]).toEqual(['', 'CBS check why barred', 'warn Barred']);
    run.carryOn();
    expect([view!.button.look, says()]).toEqual(['go', '']);
    await press();
    expect([button(), chip('line'), page360.sends]).toEqual(['Send swap', 'warn Barred', []]);
  });

  it('leaves an unknown window alone', async () => {
    page360.show('<div role="dialog"><p>SIM PIN and PUK</p><button type="button">Proceed</button></div>');
    await wait();
    await press();
    expect([says(), page360.clicks]).toEqual(['Your turn close the window in 360', []]);
  });

  it('stops when there is no SIM Swap tile on the page', async () => {
    document.getElementById('tile')!.remove();
    await press();
    expect([button(), says(), page360.clicks]).toEqual(['Swap', 'Your turn check View 360', []]);
  });
});

describe('Stop', () => {
  it('ignores the second half of a double click, then stops', async () => {
    page360.delay = 2000;
    run.press();
    await wait(200);
    run.press();
    expect(button()).toBe('Stop');
    await wait(600);
    run.press();
    expect([button(), says()]).toEqual(['Swap', 'Stopped nothing was sent']);
    await wait(10_000);
    expect(page360.clicks).toEqual(['tile', 'PROCEED']);
    await press(6000);
    expect(button()).toBe('Send swap');
  });

  it('ignores a click on Send swap that was meant for Stop', async () => {
    run.press();
    for (let i = 0; i < 200 && button() !== 'Send swap'; i++) await wait(20);
    run.press();
    await wait(200);
    expect(page360.sends).toEqual([]);
    await wait(SEND_AFTER_MS);
    run.press();
    await wait();
    expect(page360.sends).toHaveLength(1);
  });

  it.each(['Back', 'Cancel'])('leaves the wheel to an agent who clicks %s', async name => {
    page360.delay = 100_000;
    await press(500);
    if (name === 'Cancel') clickIn('Cancel');
    else { page360.show(callerChecks()); await wait(200); page360.show(calling(CALLER)); }
    await wait();
    expect(button()).toBe('Swap');
    expect(page360.sends).toEqual([]);
  });

  it('gives up on a screen that never comes', async () => {
    page360.delay = 1e9;
    await press(STEP_LIMIT_MS + 1000);
    expect([button(), says()]).toEqual(['Swap', 'Your turn check View 360']);
  });

  it('stops when View 360 is closed', async () => {
    page360.delay = 1e9;
    await press(500);
    run.closed(1);
    expect([button(), says()]).toEqual(['Swap', 'Your turn check View 360']);
  });
});

describe('a check that did not pass', () => {
  it('picks the reason and advises, without another click', async () => {
    page360.callerFailed = [RECENT];
    await press();
    expect(picked.mock.calls).toEqual([['r72']]);
    expect([button(), chip('caller'), says(), view!.say!.tone]).toEqual(['Stopped', 'bad <72h', 'Decline unless agent line', 'advice']);
    expect(page360.clicks).toEqual(['tile', 'PROCEED']);
  });

  it('takes the reason back when the agent carries on by hand', async () => {
    page360.callerFailed = [RECENT];
    await press();
    clickIn('PROCEED');
    await wait();
    expect([notes!.declined, button(), says(), chip('line')]).toEqual(['', 'Stopped', '', 'ok']);
    await press();
    expect([says(), page360.clicks.length]).toEqual(['Stopped carry on in View 360', 3]);
  });

  it('asks which one when the check can mean two things', async () => {
    page360.callerFailed = [ACTIVE];
    await press();
    expect([says(), view!.say!.actions!.map(a => a.label), chip('caller'), picked.mock.calls]).toEqual(['Which one?', ['Not Active', 'Idle'], 'bad Inactive', []]);
    change({ declined: 'idle' });
    expect([says(), chip('caller'), button()]).toEqual(['', 'bad Idle', 'Stopped']);
  });

  it('prefers a reason that also holds for agent lines', async () => {
    page360.callerFailed = [RECENT, FRAUD];
    await press();
    expect([picked.mock.calls, says()]).toEqual([[['fraud']], 'Decline then click Copy']);
  });

  it('goes on with a calling number on High Alert, but does not send by itself', async () => {
    page360.callerFailed = [ALERT];
    auto = true;
    await press();
    expect([button(), chip('caller'), page360.sends, picked.mock.calls]).toEqual(['Send swap', 'warn High Alert', [], []]);
  });

  it.each([[['Number Is Not Golden'], [['gold']], 'Decline then click Copy'], [['Line Is Prepaid'], [], 'Stopped Line Is Prepaid not passed'],
    [['Line Is Not On Hold'], [], 'Stopped Line Is Not On Hold not passed'], [[ACTIVE], [], 'Check IN DATA'], [[ACTIVE, 'Number Is Not Golden'], [['gold']], 'Decline then click Copy']
  ])('stops at the line checks: %o', async (failed, reasons, text) => {
    page360.lineFailed = failed;
    await press();
    expect([picked.mock.calls, says(), button()]).toEqual([reasons, text, 'Stopped']);
    expect(page360.clicks).toHaveLength(3);
  });

  it('says what to do about an inactive line, declines only on a click, and can be tried again once it is resumed', async () => {
    page360.lineFailed = [ACTIVE];
    await press();
    expect([view!.say!.actions!.map(a => a.label), chip('line'), view!.chips.line!.tip, button()]).toEqual([['Pooled'], 'bad Inactive', 'What to do', 'Stopped']);
    change({ declined: 'pool' });
    expect([says(), chip('line')]).toEqual(['', 'bad Pooled']);
    change({ declined: '' });
    expect(says()).toBe('Check IN DATA');
    page360.show('');
    await wait();
    // What to do stays on the chip while the agent resumes it elsewhere.
    expect([says(), view!.chips.line!.tip, button(), view!.button.look]).toEqual(['', 'What to do', 'Swap', 'go']);
    page360.lineFailed = [];
    await press(20_000);
    expect([button(), chip('line'), picked.mock.calls]).toEqual(['Send swap', 'ok', []]);
  });

  it('does not take a check for passed while its result is missing', async () => {
    page360.show(calling(CALLER));
    await wait(200);
    page360.show(callerChecks([], true));
    await wait();
    await press();
    expect([button(), chip('caller'), page360.clicks]).toEqual(['Stop', '', []]);
  });

  it('keeps a reason that the agent picked', async () => {
    change({ declined: 'mine' });
    page360.show(callerChecks([RECENT]));
    await wait();
    expect(picked).not.toHaveBeenCalled();
  });

  it('starts over with another calling number', async () => {
    page360.callerFailed = [RECENT];
    await press();
    page360.close();
    await wait();
    change({ caller: '733333333' });
    expect([notes!.declined, chip('caller'), button(), view!.button.look]).toEqual(['', '', 'Swap', 'go']);
    page360.callerFailed = [];
    await press();
    expect(button()).toBe('Send swap');
  });
});

describe('the answers', () => {
  it('waits for airtime, then goes on by itself and writes it in the notes', async () => {
    notes!.answers.airtimeBalance = empty;
    await press();
    expect([button(), says()]).toEqual(['Stop', 'Your turn tick airtime']);
    expect(document.querySelector('.row')!.textContent).toContain('Airtime');
    tickRow('Airtime');
    await wait();
    expect([button(), notes!.answers.airtimeBalance]).toEqual(['Send swap', passed('20')]);
  });

  it('waits for an M-PESA answer when none is in the notes', async () => {
    notes!.answers.mpesaBalance = empty;
    await press();
    expect(says()).toBe('Your turn tick an M-PESA answer');
    tickRow('Fuliza Limit');
    await wait();
    // "Not opted in" is not an amount.
    expect([button(), notes!.answers.fulizaLimit]).toEqual(['Send swap', empty]);
  });

  it('ticks the first one that passed, and no more than needed', async () => {
    Object.assign(notes!.answers, { mpesaBalance: { text: '9', passed: false }, mshwariLimit: passed('500'), mpesaRegDate: passed('6/2020') });
    await press();
    expect(page360.ticked).toEqual(['Airtime Balance:', 'M-Shwari Limit:']);
  });

  it.each([['6/2020', ['Airtime Balance:', 'M-PESA Registration Date:']], ['3/2015', ['Airtime Balance:']]])('ticks the M-PESA date only when it is that one: %s', async (text, ticked) => {
    Object.assign(notes!.answers, { mpesaBalance: empty, mpesaRegDate: passed(text) });
    await press(9000);
    expect(page360.ticked).toEqual(ticked);
  });

  it('does not tick again what the agent took off', async () => {
    notes!.answers.mpesaBalance = empty;
    await press();
    page360.clicks.length = 0;
    clickIn('GSM Details');
    document.querySelector<HTMLElement>('.row button')!.click();
    await wait();
    expect([page360.ticked, says()]).toEqual([[], 'Your turn tick airtime']);
  });
});

describe('the form', () => {
  const NEXT = '89254021000000000002';
  it('follows the notes, and keeps the agent’s own words', async () => {
    await press();
    for (const serial of ['', '8', '89254021', NEXT]) { change({ serial, note: `Swap: vetted\nSIMEX ${serial}` }); await wait(100); }
    expect([box('imsiSerial').value, box('comments').value, view!.button.look]).toEqual([NEXT, `Swap: vetted\nSIMEX ${NEXT}`, 'go']);
    typeIn('comments', `My own 8 words, ${NEXT}`);
    for (const serial of ['8', SERIAL]) { change({ serial, note: `Swap: vetted\nSIMEX ${serial}` }); await wait(100); }
    expect(box('comments').value).toBe(`My own 8 words, ${SERIAL}`);
  });

  it('keeps comments that were there before Swap was clicked', async () => {
    page360.show(calling(CALLER)); await wait(200);
    page360.show(form()); typeIn('comments', 'Mine'); await wait(200);
    await press();
    expect([box('comments').value, box('imsiSerial').value]).toEqual(['Mine', SERIAL]);
  });

  it.each([['', 'type the SIMEX serial'], ['892540210', 'SIMEX has 9 of 20 digits'], ['8925402100000000000X', 'SIMEX has letters in it']])(
    'starts with the serial number at "%s", and waits for it on the form', async (serial, why) => {
      auto = true;
      change({ serial, note: `Swap: vetted\nSIMEX ${serial}` });
      expect(view!.button.look).toBe('go');
      await press(20_000);
      expect([button(), view!.button.look, says()]).toEqual(['Send swap', '', `Your turn ${why}`]);
      await press();
      expect(page360.sends).toEqual([]);
      change({ serial: SERIAL, note: `Swap: vetted\nSIMEX ${SERIAL}` });
      await wait();
      // It was not there when Swap was clicked, so sending it takes a click, even with auto swap on.
      expect([button(), view!.button.look, box('imsiSerial').value, box('comments').value, page360.sends]).toEqual(['Send swap', 'go', SERIAL, notes!.note, []]);
      await press(20_000);
      expect([button(), page360.sends.map(x => x.serial)]).toEqual(['Swapped', [SERIAL]]);
    });

  it('takes a serial number that is typed while View 360 is still checking', async () => {
    page360.delay = 2000;
    change({ serial: '', note: 'Swap: vetted' });
    await press(1000);
    expect(button()).toBe('Stop');
    for (const serial of ['8925', '89254021000', SERIAL]) { change({ serial, note: `Swap: vetted\nSIMEX ${serial}` }); await wait(300); }
    expect(button()).toBe('Stop');
    await wait(20_000);
    expect([button(), view!.button.look, box('imsiSerial').value, says()]).toEqual(['Send swap', 'go', SERIAL, 'Your turn check, then Send swap']);
  });

  it.each<[Partial<SwapNotes>, string]>([
    [{ serial: '8925402' }, 'Your turn SIMEX has 7 of 20 digits'], [{ caller: '733333333' }, 'Your turn number changed, redo'],
    [{ line: '733333333' }, 'Your turn number changed, redo'], [{ declined: 'fraud' }, 'Your turn a decline reason is picked'],
    [{ todo: 'ID number didn’t pass' }, 'Your turn ID number didn’t pass']
  ])('does not send after %o', async (o, text) => {
    await press();
    change(o);
    await wait();
    expect([button(), view!.button.look, says()]).toEqual(['Send swap', '', text]);
    await press();
    expect(page360.sends).toEqual([]);
  });

  it('does not send another serial number than the one in the notes', async () => {
    await press();
    typeIn('imsiSerial', NEXT);
    await wait();
    expect([view!.button.look, says()]).toEqual(['', 'Your turn SIMEX doesn’t match']);
    await press();
    expect(page360.sends).toEqual([]);
  });

  it('marks a number that changed after it was checked', async () => {
    await press();
    change({ caller: '733333333' });
    expect(chip('caller')).toBe('warn Changed');
    change({ caller: CALLER });
    expect(chip('caller')).toBe('ok');
  });

  it('follows a swap that the agent sent by hand', async () => {
    await press();
    clickIn('Proceed');
    await wait();
    expect([button(), view!.button.look]).toEqual(['Swap', '']);
    expect(document.querySelector('#status-component')!.textContent).toContain('received');
    clickIn('PROCEED');
    await wait();
    expect([button(), page360.sends.length]).toEqual(['Swapped', 1]);
  });
});

describe('sending by itself', () => {
  beforeEach(() => { auto = true; });
  it('does it all in one click', async () => {
    await press(5000);
    expect([button(), page360.sends.length]).toEqual(['Swapped', 1]);
  });
  it('holds when the serial number changed after the click', async () => {
    run.press();
    await wait(50);
    change({ serial: '89254021000000000002' });
    await wait(5000);
    expect([button(), page360.sends]).toEqual(['Send swap', []]);
  });
  it('only counts from the next swap', async () => {
    auto = false;
    run.press();
    auto = true;
    await wait(5000);
    expect([button(), page360.sends]).toEqual(['Send swap', []]);
  });
  it('does not send after Stop', async () => {
    page360.delay = 400;
    run.press();
    await wait(550);
    run.press();
    await wait(5000);
    expect(page360.sends).toEqual([]);
  });
});

describe('what View 360 says after sending', () => {
  it('lets the agent send it again after Retry Upload', async () => {
    page360.afterSend = () => techError(true);
    auto = true;
    await press(20_000);
    expect([button(), says()]).toEqual(['Swap', 'View 360 Failed: Sorry, we experienced a technical error. Please try again later.']);
    page360.afterSend = () => received();
    clickIn('Retry Upload');
    await wait(5000);
    expect([button(), view!.button.look, box('imsiSerial').value, page360.sends.length]).toEqual(['Send swap', 'go', SERIAL, 1]);
    await press(20_000);
    expect([button(), page360.sends.length]).toEqual(['Swapped', 2]);
  });


  it.each([
    ['another result', () => received(), () => result('SIM Swap request failed', 'Failed'), 'View 360 Failed: SIM Swap request failed'],
    ['a success that is not one', () => received(), () => result('SIM Swap request is unsuccessful'), 'View 360 Success: SIM Swap request is unsuccessful'],
    ['a refusal', () => received('SIM Swap request could not be sent', 'Error'), () => result(), 'View 360 Error: SIM Swap request could not be sent']
  ])('shows %s and never claims it was swapped', async (_name, afterSend, last, text) => {
    page360.afterSend = afterSend;
    page360.result = last;
    await press();
    await press(5000);
    expect([button(), view!.button.look, says()]).toEqual(['Swap', '', text]);
    expect(page360.sends).toHaveLength(1);
    page360.close();
    await wait();
    expect(view!.button.look).toBe('go');
  });

  it('does not know when nothing comes back, and never sends twice', async () => {
    await press();
    page360.delay = 1e9;
    await press(STATUS_LIMIT_MS + 1000);
    expect([button(), says()]).toEqual(['Swap', 'Your turn check in View 360 if it was sent']);
    await press();
    expect(page360.sends).toHaveLength(1);
  });

  it('keeps a sent swap locked when the window is closed early', async () => {
    await press();
    page360.result = () => received();
    page360.delay = 500;
    await press(700);
    page360.close();
    await wait();
    await press();
    expect([button(), says(), page360.sends.length]).toEqual(['Swap', 'Done this swap was sent', 1]);
  });
});

describe('the page', () => {
  const command = (o: object) => ({ type: V360_SWAP_DO, line: LINE, step: 'form', do: 'send', serial: SERIAL, caller: CALLER, ...o });
  it('does nothing for another customer, another screen or another sender', async () => {
    await press();
    page360.clicks.length = 0;
    for (const o of [{ line: '722222222' }, { step: 'lineChecks', do: 'proceed' }, { do: 'proceed' }, { serial: '1' }, { caller: '733333333' }]) {
      const done = ask(command(o));
      await wait(7000);
      expect((await done).ok).toBe(false);
    }
    const reply = vi.fn();
    listener(command({}), { id: 'other' }, reply);
    await wait();
    expect([page360.clicks, page360.sends, reply.mock.calls]).toEqual([[], [], []]);
  });

  it('tells a notepad that opens later', async () => {
    isOpen = false;
    page360.show(calling(CALLER));
    await wait();
    isOpen = true;
    const report = vi.spyOn(run, 'report');
    listener({ type: V360_HELLO }, { id: 'me' }, () => {});
    await wait();
    expect(report.mock.calls.at(-1)![1]).toMatchObject({ step: 'calling', caller: CALLER, line: LINE });
  });

  it('reads each screen of the pop-up', () => {
    const read = (html: string) => { const doc = document.implementation.createHTMLDocument(); doc.body.innerHTML = page() + html; return readSwapPage(doc); };
    expect(['', calling(), callerChecks(), lineChecks(), lineChecks([], { title: 'Results' }), answers(), form(), received(), result(), '<div role="dialog"><p>PUK</p></div>'].map(h => read(h).step))
      .toEqual(['none', 'calling', 'callerChecks', 'lineChecks', 'lineChecks', 'answers', 'form', 'received', 'result', 'other']);
    expect(read(callerChecks()).checks.map(c => c.key)).toEqual(['active', 'tenure', 'limit', 'recent', 'alert', 'fraud']);
    expect(read(lineChecks()).checks.filter(c => c.key)).toHaveLength(10);
    expect(read(lineChecks())).toMatchObject({ checked: true, allOk: true, ready: true });
    expect(read(lineChecks(['Line Is Not Roaming']))).toMatchObject({ checked: true, allOk: false });
    expect(read(calling('', false)).ready).toBe(false);
    const done = answers('GSM Details', ['Airtime Balance:', 'Fuliza Limit:']);
    expect([read(done).ready, read(done.replace('2 of 2', '1 of 2')).ready, read(answers('GSM Details', ['Airtime Balance:'])).ready]).toEqual([true, false, false]);
    expect(read(result())).toMatchObject({ says: 'Success: SIM Swap request is successful', swapped: true });
    expect(isSwapPage({ type: V360_SWAP_PAGE, page: read(form()) })).toBe(true);
  });
});
