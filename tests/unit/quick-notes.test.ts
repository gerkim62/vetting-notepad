import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import config from '../../src/safaricom-vetting-config.json';
import { QuickNotes, noteEnding, noteId, readChoices, type Choices } from '../../src/lib/quick-notes.js';
import { freshTemplate, updateTemplates } from '../../src/lib/sms-upgrade.js';
import { upgradeTypes } from '../../src/lib/config-upgrade.js';
import type { VettingType } from '../../src/types/index.js';

const quick = config.quickNotes;
const guides = quick.groups.flatMap(g => g.guides);
const add = (diy: string, hakikisha: string) => noteEnding(quick, readChoices(quick, { diy, hakikisha }));

describe('SMS endings', () => {
  it('ends every SMS in "Thank you.", unless that would make it two', () => {
    const without = config.quickSmsTemplates.filter(s => !s.text.endsWith(' Thank you.'));
    expect(without.map(s => s.id)).toEqual(['sms_pin_forgot_334']);
    for (const s of without) expect([s.text.length <= 160, `${s.text} Thank you.`.length > 160]).toEqual([true, true]);
    for (const s of config.quickSmsTemplates.filter(x => !without.includes(x))) {
      expect(s.text).toMatch(/[.!] Thank you\.$/);
      expect(s.text).not.toMatch(/Safaricom\. Thank you|choosing Safaricom/);
    }
  });

  it('changes only the ending of saved templates, and nothing in a reworded one', () => {
    const [a, b, c] = config.quickSmsTemplates;
    const old = (text: string, ending: string) => text.replace(/Thank you\.$/, ending);
    const saved = [
      { ...a!, title: 'My title', text: old(a!.text, 'Safaricom.') },
      { ...b!, text: old(b!.text, 'Thank you for choosing Safaricom.') },
      { ...c!, text: 'My own words. Safaricom.' },
      { id: 'mine', title: 'Mine', text: 'Hello. Safaricom.' }
    ];
    expect(updateTemplates(saved, config.quickSmsTemplates)).toBe(true);
    expect(saved.map(s => s.text)).toEqual([a!.text, b!.text, 'My own words. Safaricom.', 'Hello. Safaricom.']);
    expect(saved[0]!.title).toBe('My title');
    expect(updateTemplates(saved, config.quickSmsTemplates)).toBe(false);
  });
});

describe('checked SMS texts', () => {
  it('replaces every earlier wording, with either ending, and keeps reworded ones', () => {
    const changed = config.quickSmsTemplates.filter(s => 'was' in s);
    // 11 since the two Paybill Reversal messages gained {PAYBILL}; the loop below checks both.
    expect(changed).toHaveLength(11);
    for (const now of changed) {
      const { was } = now as { was: string[] };
      for (const text of was.flatMap(w => [w, w.replace(/Thank you\.$/, 'Safaricom.')])) {
        const saved = [{ id: now.id, title: now.title, text }];
        updateTemplates(saved, config.quickSmsTemplates);
        expect(saved[0]!.text).toBe(now.text);
      }
      const mine = [{ id: now.id, title: 'Mine', text: `Hi. ${was[0]}` }];
      expect(updateTemplates(mine, config.quickSmsTemplates)).toBe(false);
    }
  });
  it('has one PIN reset text with both ways in one SMS, and drops the longer one it replaced', () => {
    const now = config.quickSmsTemplates.find(s => s.id === 'sms_pin_forgot_334')!;
    expect(now.text).toMatch(/Security Questions or Secondary Number in your name\.$/);
    expect(now.text.length).toBeLessThanOrEqual(160);
    const start = config.types.find(t => t.id === 'startkey')!;
    expect(start.diyActions!.find(d => d.label === 'PIN Reset')!.smsId).toBe(now.id);
    const old = { title: 'Old', ...now.replaces! };
    const saved = [{ ...old }, { id: 'mine', title: 'Mine', text: old.text }];
    expect(updateTemplates(saved, config.quickSmsTemplates)).toBe(true);
    expect(saved.map(s => s.id)).toEqual(['mine']);
    expect(updateTemplates([{ ...old, text: `Hi. ${old.text}` }], config.quickSmsTemplates)).toBe(false);
  });
  it('does not save the earlier wordings', () => {
    for (const s of config.quickSmsTemplates) expect(Object.keys(freshTemplate(s))).not.toEqual(expect.arrayContaining(['was']));
    expect(config.quickSmsTemplates.flatMap(s => Object.keys(freshTemplate(s)))).not.toContain('replaces');
  });
  it('says *456*9# nowhere but in the earlier wordings', () => {
    const now = JSON.stringify(config, (key, value) => (key === 'was' || key === 'titleWas' ? undefined : value));
    expect(now).not.toContain('*456*9#');
    expect(config.quickSmsTemplates.some(s => s.id === 'sms_hakikisha')).toBe(false);
  });
});

describe('opting back in', () => {
  const sms = (id: string) => config.quickSmsTemplates.find(s => s.id === id)!.text;
  it('gives the steps of SAKA CALL-0004 and MSCK-0003, each in one SMS', () => {
    expect(sms('sms_hakikisha_back_234')).toContain('*234# > 98 > M-PESA Information > Hakikisha > Opt Back');
    expect(sms('sms_promo_back_456')).toContain('*456# > Stop > Marketing messages > Check Stopped Marketing Messages');
  });
  it('adds a button for each to saved types, once', () => {
    const ids = ['diy_hakikisha_back', 'diy_promo_back_456'];
    const saved = structuredClone(config.types) as unknown as VettingType[];
    const has = () => saved.flatMap(t => t.diyActions ?? []).map(d => d.id).filter(id => ids.includes(id)).sort();
    const drop = () => { for (const t of saved) if (t.diyActions) t.diyActions = t.diyActions.filter(d => !ids.includes(d.id)); };
    drop();
    upgradeTypes(saved, config.types as unknown as VettingType[], 27);
    expect(has()).toEqual(ids);
    drop();
    upgradeTypes(saved, config.types as unknown as VettingType[], 28);
    expect(has()).toEqual([]);
  });
});

describe('note ending', () => {
  it('words every combination', () => {
    expect(add('sent', 'educated')).toBe('. DIY sent, educated on Hakikisha');
    expect(add('educated', 'sent')).toBe('. Hakikisha sent, educated on DIY');
    expect(add('sent', 'sent')).toBe('. DIY and Hakikisha sent');
    expect(add('educated', 'educated')).toBe('. Educated on DIY and Hakikisha');
    expect(add('sent', '')).toBe('. DIY sent');
    expect(add('', 'educated')).toBe('. Educated on Hakikisha');
    expect(add('', '')).toBe('');
  });
  it('starts with DIY sent and Hakikisha educated', () => {
    for (const saved of [null, 'x', { diy: 5 }]) expect(readChoices(quick, saved)).toEqual({ diy: 'sent', hakikisha: 'educated' });
  });
});

describe('Quick notes window', () => {
  let counted: string[], copied: string[], saved: Choices | null, ok: boolean, notes: QuickNotes, root: HTMLElement, overlay: HTMLElement;
  const noteCopied = vi.fn(), failed = vi.fn();
  const button = (text: string) => [...root.querySelectorAll<HTMLElement>('button')].find(b => b.textContent === text)!;
  const smsOf = (title: string) => root.querySelector<HTMLElement>(`[aria-label="Copy ${title} SMS"]`)!;
  const noteOf = (title: string) => root.querySelector<HTMLElement>(`[aria-label="Copy ${title} note"]`)!;
  const tick = () => new Promise(r => setTimeout(r, 0));
  const press = async (el: HTMLElement) => { el.click(); await tick(); };
  const inputs = () => [...root.querySelectorAll('input')];
  const type = (i: number, value: string) => { inputs()[i]!.value = value; inputs()[i]!.dispatchEvent(new Event('input')); };
  const clipboard = (readText: () => Promise<string>) => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText } });

  let panel: boolean[] = [];
  beforeEach(() => {
    counted = []; copied = []; saved = null; ok = true;
    vi.clearAllMocks();
    document.body.innerHTML = '<div id="o" hidden></div><div id="q" hidden></div>';
    root = document.getElementById('q')!; overlay = document.getElementById('o')!;
    notes = new QuickNotes(root, overlay, quick, {
      sms: (id, values) => (config.quickSmsTemplates.find(s => s.id === id)?.text ?? '').replace(/\{(.+?)\}/g, (m, k) => values[k] ?? m),
      copy: async text => { if (ok) copied.push(text); return ok; },
      shrinkTo: () => root.getBoundingClientRect(), saveChoices: c => { saved = { ...c }; }, onNoteCopied: noteCopied, onOpen: on => { panel.push(on); }, count: (...c) => { counted.push(c.join(' ')); }, onCopyFailed: failed
    });
    notes.open();
  });

  // A window that is still closing would take the next test's Esc.
  afterEach(async () => {
    notes.close();
    await vi.waitFor(() => expect(root.hidden).toBe(true));
  });

  it('uses a real SMS for every guide', () => {
    expect(guides).toHaveLength(14);
    for (const g of guides) expect(config.quickSmsTemplates.some(s => s.id === g.sms)).toBe(true);
  });

  it('shows the guides under their headings', () => {
    expect([...root.querySelectorAll('h3')].map(h => [h.textContent, h.nextElementSibling!.children.length]))
      .toEqual([['M-PESA', 7], ['PUK and calls', 4], ['Fraud and promos', 3]]);
  });

  it('fits every guide in one SMS', () => {
    for (const g of guides) {
      const text = config.quickSmsTemplates.find(s => s.id === g.sms)!.text.replace('{MSISDN}', '254700000001').replace('{PUK}', '12345678');
      expect(text, g.title).not.toContain('{');
      expect(text.length, g.title).toBeLessThanOrEqual(160);
    }
  });

  it('copies a note with the ending at the click, ticks it and closes', async () => {
    const raised = button('SR raised168h');
    raised.click();
    button('SR raised72h').click();
    await tick();
    expect(copied).toEqual(['SR raised, 168h SLA. Educated on Hakikisha']);
    expect(noteCopied).toHaveBeenCalledOnce();
    expect(raised.classList.contains('copied')).toBe(true);
    expect(root.hidden).toBe(false);
    await vi.waitFor(() => expect(root.hidden).toBe(true));
    expect(raised.classList.contains('copied')).toBe(false);
  });

  it('says nothing about DIY in a note about waiting', async () => {
    for (const [label, note] of [['Reversal initiated72h', 'Reversal initiated, 72h SLA. Educated on Hakikisha'], ['Reversal: be patient', 'Advised to be patient'], ['Reversal: await call', 'Advised to await a call from Safaricom'], ['Reversal initiated2h', 'Reversal initiated, 2h SLA. DIY sent, educated on Hakikisha']] as const) {
      await press(button(label));
      expect(copied.at(-1)).toBe(note);
      await vi.waitFor(() => expect(root.hidden).toBe(true));
      notes.open();
    }
  });

  it('switches a choice off when it is clicked again, and remembers it', async () => {
    await press(button('Sent'));
    expect(saved).toEqual({ diy: '', hakikisha: 'educated' });
    await press(button('Liaise with recipient or report to police'));
    expect(copied).toEqual(['Advised to liaise with recipient or report to police. Educated on Hakikisha']);
  });

  it('says sent only when the SMS was copied since it was opened', async () => {
    const row = () => smsOf('Unlock PIN').parentElement!.classList;
    await press(smsOf('Unlock PIN'));
    expect(copied).toEqual([config.quickSmsTemplates.find(s => s.id === guides.find(g => g.title === 'Unlock PIN')!.sms)!.text]);
    expect([notes.isOpen, row().contains('sent')]).toEqual([true, true]);
    await press(noteOf('Unlock PIN'));
    notes.open();
    expect(row().contains('sent')).toBe(false);
    expect(smsOf('Unlock PIN').textContent).toBe('Unlock PINSMS');
    await press(noteOf('Unlock PIN'));
    expect(copied.slice(1)).toEqual(['DIY PIN unlock *334# sent via SMS', 'Educated on DIY PIN unlock *334#']);
  });

  it('sends a PUK only when both are right, and forgets them', async () => {
    await press(smsOf('Send PUK'));
    const go = root.querySelector<HTMLButtonElement>('.qn-go')!;
    type(0, '0700 000 001'); type(1, '1234567');
    expect(go.disabled).toBe(true);
    type(1, '1234 5678');
    expect(go.disabled).toBe(false);
    await press(go);
    expect(copied[0]).toContain('for 0700000001 is 12345678.');
    expect(inputs().map(i => i.value)).toEqual(['', '']);
    expect(smsOf('Send PUK').parentElement!.classList.contains('sent')).toBe(true);
    await press(smsOf('Send PUK'));
    type(0, '0700000001'); type(1, '12345678');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(notes.isOpen).toBe(false);
    expect(inputs().map(i => i.value)).toEqual(['', '']);
    expect(saved).toBeNull();
  });

  it('pastes into the PUK boxes, and says what is wrong', async () => {
    await press(smsOf('Send PUK'));
    const paste = (i: number) => press(root.querySelectorAll<HTMLElement>('.qn-field button')[i]!);
    clipboard(async () => 'hello');
    await paste(0);
    expect(root.querySelector('small')!.textContent).toBe('Not a phone number');
    expect(inputs()[0]!.value).toBe('');
    clipboard(async () => '0700000001');
    await paste(0);
    expect(inputs()[0]!.value).toBe('0700000001');
    await paste(1);
    expect(root.querySelector('small')!.textContent).toBe('Not a PUK (8 digits)');
  });

  it('does not claim a copy that failed', async () => {
    ok = false;
    await press(smsOf('DIY Statement'));
    expect(failed).toHaveBeenCalledOnce();
    expect(notes.isOpen).toBe(false);
  });

  it('closes on a click outside, and can be opened again on the way', async () => {
    overlay.click();
    expect(notes.isOpen).toBe(false);
    expect(root.classList.contains('closing')).toBe(true);
    expect(panel.at(-1)).toBe(true);
    notes.open();
    await new Promise(r => setTimeout(r, 200));
    expect(root.hidden).toBe(false);
    expect(root.classList.contains('closing')).toBe(false);
  });

  it('has a cross at the end where the button is, in line with it', async () => {
    const cross = overlay.querySelector<HTMLElement>('[aria-label="Close"]')!;
    overlay.getBoundingClientRect = () => ({ top: 0, height: 700, left: 0, width: 280 }) as DOMRect;
    for (const [top, isHigh] of [[600, false], [60, true]] as const) {
      root.getBoundingClientRect = () => ({ top, height: 34, left: 240, width: 34 }) as DOMRect;
      notes.open();
      expect([root, overlay].map(e => e.classList.contains('at-top'))).toEqual([isHigh, isHigh]);
      expect(cross.style.getPropertyValue('--at')).toBe('257px');
      cross.click();
      expect(notes.isOpen).toBe(false);
    }
  });

  const moved = () => Object.defineProperty(new MouseEvent('mousemove', { bubbles: true }), 'movementX', { value: 2 });

  it('previews what a button copies', async () => {
    const preview = document.querySelector<HTMLElement>('.qn-preview')!;
    const over = (el: HTMLElement) => el.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    over(button('SR raised72h'));
    await new Promise(r => setTimeout(r, 350));
    // Nothing covers the notes until the pointer moves.
    expect(preview.hidden).toBe(true);
    button('SR raised72h').dispatchEvent(moved());
    expect(preview.hidden).toBe(true);
    await vi.waitFor(() => expect(preview.hidden).toBe(false));
    expect(preview.textContent).toBe('SR raised, 72h SLA. Educated on Hakikisha');
    over(noteOf('Hakikisha'));
    expect(preview.textContent).toBe('Educated on Hakikisha');
    over(smsOf('Send PUK'));
    expect(preview.textContent).toContain('for (number) is (PUK).');
    smsOf('Send PUK').click();
    expect(preview.hidden).toBe(true);
    over(noteOf('DIY Statement'));
    await new Promise(r => setTimeout(r, 350));
    expect(preview.hidden).toBe(true);
  });

  it('puts the bubble over the button, or under it when there is no room', async () => {
    const preview = document.querySelector<HTMLElement>('.qn-preview')!;
    const rect = (left: number, top: number, width: number, height: number) => () => new DOMRect(left, top, width, height);
    globalThis.DOMRect ??= class { constructor(public left: number, public top: number, public width: number, public height: number) {} get right() { return this.left + this.width; } get bottom() { return this.top + this.height; } } as never;
    overlay.getBoundingClientRect = rect(0, 0, 283, 520);
    Object.defineProperties(preview, { offsetWidth: { value: 200 }, offsetHeight: { value: 50 } });
    root.dispatchEvent(moved());
    const show = async (el: HTMLElement, left: number, top: number) => {
      el.getBoundingClientRect = rect(left, top, 40, 26);
      el.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
      await vi.waitFor(() => expect(preview.hidden).toBe(false));
      return [preview.style.left, preview.style.top, preview.style.getPropertyValue('--tail'), preview.classList.contains('under'), preview.classList.contains('sms')];
    };
    expect(await show(noteOf('DIY Statement'), 120, 300)).toEqual(['40px', '241px', '100px', false, false]);
    expect(await show(smsOf('Send PUK'), 235, 40)).toEqual(['75px', '75px', '180px', true, true]);
  });

  it('has the note that is copied most beside the button, and says what it copies', async () => {
    const box = document.createElement('div');
    notes.showBeside(box);
    const [short, long] = [...box.querySelectorAll<HTMLElement>('button')];
    expect(box.textContent).toBe('Reversal initiated2h72h');
    expect([short!.dataset.tip, long!.dataset.tip]).toEqual(['Reversal initiated, 2h SLA. DIY sent, educated on Hakikisha', 'Reversal initiated, 72h SLA. Educated on Hakikisha']);
    await press(button('Sent'));
    expect(short!.dataset.tip).toBe('Reversal initiated, 2h SLA. Educated on Hakikisha');
    notes.setChoices(null);
    ok = false;
    await press(short!);
    expect([counted, failed.mock.calls.length]).toEqual([[], 1]);
    ok = true;
    await press(short!);
    await press(long!);
    expect(copied).toEqual([short!.dataset.tip, long!.dataset.tip]);
    expect(counted).toEqual(['note reversal_initiated_2h copied', 'note reversal_initiated_72h copied']);
    expect(noteCopied).toHaveBeenCalledTimes(2);
  });

  it('counts notes that share an id apart, and the others by their id', () => {
    expect(quick.notes.map(n => noteId(quick, n))).toEqual(['reversal_initiated_2h', 'reversal_initiated_72h', 'sr_raised_72h', 'sr_raised_168h',
      'reversal_patient', 'reversal_await_call', 'report_police']);
  });

  it('puts the notes at the end where the button is', async () => {
    const at = (top: number) => () => ({ top, height: 34, left: 0, width: 34 }) as DOMRect;
    const parts = () => [...root.querySelector('.qn-list')!.children].map(e => e.className || e.tagName);
    const guidesOnly = ['H3', 'qn-guides', 'H3', 'qn-guides', 'H3', 'qn-guides'];
    overlay.getBoundingClientRect = () => ({ top: 0, height: 700, left: 0, width: 280 }) as DOMRect;
    for (const [top, want] of [[600, [...guidesOnly, 'qn-extras', 'qn-notes']], [60, ['qn-extras', 'qn-notes', ...guidesOnly]], [600, [...guidesOnly, 'qn-extras', 'qn-notes']]] as const) {
      root.getBoundingClientRect = at(top);
      notes.open();
      expect(parts()).toEqual(want);
    }
  });

  it('counts a note once, and a guide once each time the window is open', async () => {
    await press(smsOf('456 Reversal'));
    await press(smsOf('456 Reversal'));
    await press(noteOf('456 Reversal'));
    expect(counted).toHaveLength(1);
    expect(counted[0]).toMatch(/^diy sms_\w+ sent$/);
  });

  it('counts notes and advice, and nothing that was not copied', async () => {
    ok = false;
    await press(button('SR raised72h'));
    expect(counted).toEqual([]);
    ok = true;
    await vi.waitFor(() => expect(root.hidden).toBe(true));
    notes.open();
    await press(button('SR raised72h'));
    expect(counted).toEqual(['note sr_raised_72h copied']);
    await vi.waitFor(() => expect(root.hidden).toBe(true));
    notes.open();
    await press(noteOf('456 Reversal'));
    expect(counted[1]).toMatch(/^diy sms_\w+ educated$/);
  });
});
