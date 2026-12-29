import { describe, expect, it } from 'vitest';
import config from '../../src/safaricom-vetting-config.json';
import { buildNote, noteLabel, noteName, policyNote, type NoteInput } from '../../src/lib/note.js';
import { isVettingClipboardText, parseVettingText } from '../../src/lib/parser.js';
import type { VettingField, VettingType } from '../../src/types/index.js';

const types = config.types as VettingType[];
const type = (id: string) => types.find(t => t.id === id)!;
const items = (t: VettingType) => [...t.required, ...t.optional];
const P = { sw_name: 'JANE DOE', sw_idnum: '1234567', sw_yob: '1990' };
const note = (t: VettingType, n: Partial<NoteInput>) => buildNote(t, { values: {}, status: {}, ...n });
const top = (id: string, n: Partial<NoteInput>) => note(type(id), n).split('\n')[0];
const swap = (n: Partial<NoteInput>) => top('swap', n);
const start = (values: object) => Object.fromEntries(Object.entries(values).map(([k, v]) => [k.replace('sw_', 'sk_'), v]));
const TWO = { sw_airtime_bal: '10', sw_fuliza_limit: '500' };

describe('the top line of a copied note', () => {
  it('says the result once', () => {
    expect(note(type('swap'), { values: { sw_callno: '712345678', ...P, ...TWO }, order: ['sw_name', 'sw_idnum', 'sw_yob', 'sw_fuliza_limit'] })).toBe([
      'Swap: Vetting passed, swapped', 'Calling No: 712345678', 'Name: JANE DOE', 'ID: 1234567', 'YOB: 1990', 'Fuliza: 500', 'Airtime: 10'
    ].join('\n'));
    expect(top('startkey', { values: start({ ...P, ...TWO }) })).toBe('Start Key: Vetting passed, issued');
    expect(top('puk', { values: { puk_name: 'A', puk_idnum: '1', puk_yob: '1990' } })).toBe('PUK: Vetting passed');
    expect(swap({ values: P })).toBe('Swap');
  });

  it('names only the failed primary details, in a fixed order', () => {
    const status = { sw_yob: 'failed', sw_idnum: 'failed', sw_airtime_bal: 'failed' };
    expect(note(type('swap'), { values: { ...P, sw_airtime_bal: '3' }, status })).toBe(
      'Swap: Failed ID, YOB, visit RC\nName: JANE DOE\nID: 1234567 (Failed)\nYOB: 1990 (Failed)\nAirtime: 3 (Failed)');
  });

  it('tells a first failure from a second', () => {
    const status = { sw_airtime_bal: 'failed' };
    expect(swap({ values: P, status })).toBe('Swap: Vetting failed, confirm details and call back');
    expect(swap({ values: P, status, attempt: 2 })).toBe('Swap: Vetting failed again, visit RC');
  });

  it.each([
    ['swap', 'sw_call_inactive', 'Swap: Declined, calling no. not active on IN data, visit RC or agent'],
    ['swap', 'sw_call_idle', 'Swap: Declined, calling no. Idle on IN data, visit RC'],
    ['swap', 'sw_call_72h', 'Swap: Declined, calling no. swapped <72h, call from agent'],
    ['swap', 'sw_call_30d', 'Swap: Declined, calling no. AON <30d, call from agent'],
    ['swap', 'sw_call_roam', 'Swap: Declined, calling no. roaming, email customercare or advantage'],
    ['swap', 'sw_call_2swaps', 'Swap: Declined, calling no. 2 swaps/24h, call from agent'],
    ['swap', 'sw_call_not_saf', 'Swap: Declined, calling no. not Safaricom, visit RC or agent'],
    ['swap', 'swap_aon_2d', 'Swap: Declined, line to swap AON <2d, visit RC'],
    ['swap', 'swap_high_alert', 'Swap: Declined, line to swap on high alert, visit RC'],
    ['swap', 'swap_roam', 'Swap: Declined, line to swap roaming, visit RC or email customercare'],
    ['swap', 'swap_diverts', 'Swap: Declined, refused to cancel barring/divert, visit RC'],
    ['swap', 'swap_failed_twice', 'Swap: Declined, failed vetting twice before, visit RC'],
    ['swap', 'sw_call_fraud', 'Swap: Declined, calling no. in fraud location, line barred, visit RC'],
    ['swap', 'swap_pooled', 'Swap: Declined, line to swap pooled, visit RC'],
    ['swap', 'swap_whitelist', 'Swap: Declined, line to swap whitelisted, visit RC'],
    ['swap', 'swap_golden', 'Swap: Declined, line to swap is golden, visit RC'],
    ['swap', 'swap_outbound', 'Swap: Declined, outbound unanswered x2, visit RC'],
    ['swap', 'swap_consent', 'Swap: Declined, owner refused consent on outbound, visit RC'],
    ['swap', 'swap_fraud_loc', 'Swap: Declined, line to swap in fraud location, visit RC'],
    ['startkey', 'sk_call_on_behalf', 'Start Key: DIY advised'],
    ['startkey', 'sk_call_inactive', 'Start Key: Declined, calling no. not active on IN data, call from active line'],
    ['startkey', 'sk_call_pooled_self', 'Start Key: Declined, line pooled, visit RC'],
    ['startkey', 'sk_call_fraud', 'Start Key: Declined, calling no. in fraud location, line barred, visit RC'],
    ['startkey', 'sk_rule_24h_txn', 'Start Key: Declined, 24h auth txn, visit RC'],
    ['startkey', 'sk_rule_24h_swap', 'Start Key: Declined, M-PESA line swapped <24h, call after 24h'],
  ])('%s %s', (id, rule, line) => {
    expect(top(id, { status: { [rule]: 'failed' } })).toBe(line);
  });

  it('puts a decline before any other result, and the comment before both', () => {
    const status = { sw_call_72h: 'failed', sw_yob: 'failed' };
    expect(swap({ values: P, status })).toContain('Declined, calling no. swapped');
    expect(note(type('swap'), { values: { ...P, _comment: 'My words' }, status })).toMatch(/^Swap: My words\nDeclined, calling no. swapped <72h, call from agent\nName: JANE DOE\n/);
  });

  it('says when an answer cannot count', () => {
    const skip = (it: VettingField) => it.id === 'sw_kcb_limit';
    expect(note(type('swap'), { values: { ...P, sw_airtime_bal: '1', sw_kcb_limit: 'None' }, skip })).toMatch(/^Swap\n[^]*\nAirtime: 1\nKCB: None \(not counted\)$/);
  });

  it('uses the names and advice of custom types as they are', () => {
    const mine: VettingType = { id: 'c1', name: 'My Type', required: [{ id: 'a', label: 'Full Names // x', role: 'primary' }], optional: [{ id: 'r', label: 'My Rule', itemType: 'policy', role: 'policy', violationAdvice: 'Do this.' }] };
    expect(note(mine, { values: { a: 'JANE' } })).toBe('My Type: Vetting passed\nFull Names: JANE');
    expect(note(mine, { status: { r: 'failed' } })).toBe('My Type: Declined, Do this.');
  });
});

describe('short names in the config', () => {
  it('are never the same twice', () => {
    expect(new Set(types.map(t => noteName(t).toLowerCase())).size).toBe(types.length);
    for (const t of types) {
      const labels = items(t).filter(f => f.itemType !== 'policy').map(noteLabel);
      expect(new Set(labels).size, t.id).toBe(labels.length);
      const notes = items(t).filter(f => f.itemType === 'policy').map(policyNote);
      expect(new Set(notes).size, t.id).toBe(notes.length);
      expect(items(t).filter(f => f.itemType === 'policy' && !f.noteText), t.id).toEqual([]);
    }
  });

  it('say RC in notes and comments, but not in SMS to customers', () => {
    expect(JSON.stringify(types.map(t => [t.comments, items(t).map(f => f.noteText)]))).not.toMatch(/Retail Cent|Care Desk|\bshop\b/i);
    expect(JSON.stringify(config.quickSmsTemplates)).not.toMatch(/\bRC\b/);
  });
});

describe('reading a new note back', () => {
  const roundTrip = (t: VettingType, n: Partial<NoteInput>) => {
    const text = note(t, n);
    const read = parseVettingText(text, types, 'general');
    expect(read.typeId, text).toBe(t.id);
    const again = note(t, { ...n, values: { ...read.values, _comment: read.comment }, status: read.status, diy: read.diy, attempt: read.attempt });
    expect(again).toBe(text);
    return read;
  };

  it('reads self-service advice in the wording of now and of before', () => {
    const start = types.find(t => t.id === 'startkey')!;
    const [reset, manager] = start.diyActions!;
    const text = note(start, { values: { sk_name: 'JANE DOE' }, diy: [reset!.id, manager!.id] });
    expect(text).toContain('Educated on *334# M-PESA PIN reset and Educated');
    const old = text.replace('PIN reset and', 'PIN reset via Secondary Number and');
    for (const x of [text, old]) expect(parseVettingText(x, types, 'general').diy).toEqual([reset!.id, manager!.id]);
  });

  it.each(types.map(t => [t.id, t] as const))('%s: every field, rule and mark', (_, t) => {
    const fields = items(t).filter(f => f.itemType !== 'policy');
    const values = Object.fromEntries(fields.map((f, i) => [f.id, f.itemType === 'action' ? 'Done' : `value ${i}`]));
    const order = fields.map(f => f.id);
    const read = roundTrip(t, { values, order });
    expect(read.comment).toBe('');
    expect(read.values).toEqual(values);
    const vetted = fields.filter(f => f.role === 'primary' || f.role === 'secondary');
    for (const f of vetted) {
      const back = roundTrip(t, { values, order, status: { [f.id]: 'failed' } });
      if (!f.group) expect(back.status[f.id]).toBe('failed');
    }
    for (const f of items(t).filter(x => x.itemType === 'policy')) {
      const back = roundTrip(t, { values, order, status: { [f.id]: 'failed' } });
      expect([back.comment, back.status[f.id]]).toEqual(['', 'failed']);
      const noted = roundTrip(t, { values: { ...values, _comment: 'Called twice: no luck' }, order, status: { [f.id]: 'failed' } });
      expect([noted.comment, noted.status[f.id]]).toEqual(['Called twice: no luck', 'failed']);
    }
    for (const d of t.diyActions ?? []) expect(roundTrip(t, { values, order, diy: [d.id] }).diy).toEqual([d.id]);
    roundTrip(t, { values, order, diy: t.diyActions?.map(d => d.id) });
  });

  it('keeps a second failure', () => {
    expect(roundTrip(type('swap'), { values: P, status: { sw_airtime_bal: 'failed' }, attempt: 2 }).attempt).toBe(2);
  });

  it('is offered for pasting, but other text that starts alike is not', () => {
    expect(isVettingClipboardText('Swap: Vetting passed, swapped\nCalling No: 712345678', types)).toBe(true);
    expect(isVettingClipboardText('Swap\nName: JANE', types)).toBe(true);
    expect(isVettingClipboardText('Swap: shifts\nsee you at 5', types)).toBe(false);
  });
});

describe('reading an old note', () => {
  const read = (text: string) => parseVettingText(text, types, 'general');

  it('reads marks and declined reasons', () => {
    const r = read(`SIM Swap: Policy restriction triggered. ${items(type('swap')).find(f => f.id === 'sw_call_30d')!.violationAdvice}
Vetting: Failed
Calling Number: 0712345678
Age <30d: Violated (Policy Restriction)
Full Names: JANE DOE (Passed)
Year of Birth: 1990 (Failed)`);
    expect(r).toMatchObject({ typeId: 'swap', values: { sw_callno: '0712345678', sw_name: 'JANE DOE', sw_yob: '1990' }, status: { sw_call_30d: 'failed', sw_name: null, sw_yob: 'failed' } });
    expect(Object.keys(r.values)).toHaveLength(3);
  });

  it('reads Not Active and Idle apart, also from a note copied before Idle had its own reason', () => {
    const status = (reason: string) => read(`Swap: Declined, calling no. ${reason}\nCalling No: 712345678`).status;
    expect(status('not active on IN data, visit RC')).toMatchObject({ sw_call_inactive: 'failed' });
    expect(status('not active on IN data, visit RC or agent')).toMatchObject({ sw_call_inactive: 'failed' });
    expect(status('Idle on IN data, visit RC')).toMatchObject({ sw_call_idle: 'failed' });
  });

  it('keeps items that were removed out of other fields', () => {
    const agent = read('SIM Swap: Line swapped successfully.\nVetting: Passed\nLine to Swap: 0722999999\nAgent Line: Done\nApps Wiped: Done');
    expect(agent.values).toEqual({ sw_msisdn: '0722999999', swap_apps_wiped: 'Done' });
    const pooled = read('M-PESA Start Key / Forgotten PIN: Policy restriction triggered. Calling from a pooled line on behalf of an active line. Advised to call back from an active line.\nVetting: Failed\nCalling Number: 0712345678\nPooled: Violated (Policy Restriction)');
    expect(pooled.typeId).toBe('startkey');
    expect(pooled.comment).toContain('on behalf of an active line');
    expect(pooled.status).toEqual({});
    expect(read('SIM Swap: Referred to Retail Centre with original ID.\nVetting: Passed\nID Number: 1234567 (Passed)')).toMatchObject({ typeId: 'swap', comment: 'Referred to Retail Centre with original ID.', values: { sw_idnum: '1234567' } });
  });
});
