import { describe, it, expect } from 'vitest';
import config from '../../src/safaricom-vetting-config.json';
import { sortTypes, upgradeTypes } from '../../src/lib/config-upgrade.js';
import type { VettingType } from '../../src/types/index.js';

const defaults = () => structuredClone(config.types) as VettingType[];
const v3 = () => defaults().filter(t => !t.since).map(t => {
  t.optional = t.optional.filter(f => !f.id.startsWith('sk_call_pooled'));
  t.diyActions = t.diyActions?.filter(d => !d.since);
  for (const f of [...t.required, ...t.optional]) { delete f.lenAlt; delete f.phone; delete f.kind; delete f.caller; delete f.v360PasteOnly; delete f.since; if (f.role === 'secondary') delete f.v360; }
  t.optional = t.optional.filter(f => !f.id.endsWith('_bundle') || f.id === 'sw_bundle');
  for (const r of t.retired ?? []) t.optional.push({ id: r.id, label: 'Alternative Number', len: 10, role: 'identifier' });
  delete t.retired;
  return t;
});

describe('upgrading saved settings', () => {
  /* A template that gained a variable is no use while the type does not know the variable's name:
     the SMS would go out with a literal {PAYBILL} in it. */
  it('teaches a saved Paybill Reversal the paybill variable', () => {
    const saved = defaults();
    const type = saved.find(t => t.id === 'paybill_reversal');
    if (!type?.contacts) throw new Error('no paybill_reversal contacts in the config');
    delete (type.contacts as { paybill?: string }).paybill;      // as it is for anyone upgrading
    expect(upgradeTypes(saved, defaults(), 31)).toBe(true);
    expect(saved.find(t => t.id === 'paybill_reversal')?.contacts?.paybill).toBe('PAYBILL');
  });

  it('brings a version 3 setup level with the new config', () => {
    const saved = v3();
    const q = saved.find(t => t.id === 'startkey')!.optional.find(f => f.id === 'sk_sec_questions')!;
    Object.assign(q, { role: 'secondary' }); delete q.itemType; delete q.excludeFromCount;
    expect(upgradeTypes(saved, defaults(), 3)).toBe(true);
    const start = saved.find(t => t.id === 'startkey')!;
    expect(start.optional.find(f => f.id === 'sk_sec_questions')).toMatchObject({ role: 'action', itemType: 'action', excludeFromCount: true });
    expect(start.optional.map(f => f.id)).toEqual(defaults().find(t => t.id === 'startkey')!.optional.map(f => f.id));
    expect(start.diyActions?.some(d => d.smsId === 'sms_pin_forgot_334')).toBe(true);
    expect(saved.some(t => t.id === 'till_puk')).toBe(true);
    expect(saved.find(t => t.id === 'swap')!.optional.find(f => f.id === 'sw_fdn1')?.v360).toBe('fdns');
  });

  it('hands a setup already up to date the new own-line rule, and leaves its wording alone', () => {
    const saved = defaults();
    const rule = saved.find(t => t.id === 'startkey')!.optional!.find(f => f.id === 'sk_call_inactive')!;
    delete rule.onlyWhenDifferent;
    rule.label = 'Not Active // my wording';
    rule.violationAdvice = 'My own advice';
    expect(upgradeTypes(saved, defaults(), 30)).toBe(true);
    expect(rule.onlyWhenDifferent).toBe('sk_msisdn');
    expect(rule.label).toBe('Not Active // my wording');
    expect(rule.violationAdvice).toBe('My own advice');
  });

  it('keeps edits, and does not bring back what the user deleted', () => {
    const saved = v3().filter(t => t.id !== 'pooled');
    const swap = saved.find(t => t.id === 'swap')!;
    swap.required[0]!.label = 'My label';
    swap.optional = swap.optional.filter(f => f.id !== 'sw_storo');
    upgradeTypes(saved, defaults(), 3);
    expect(swap.required[0]!.label).toBe('My label');
    expect(swap.optional.some(f => f.id === 'sw_storo')).toBe(false);
    expect(saved.some(t => t.id === 'pooled')).toBe(false);
  });

  it('puts the secondary questions in the agreed order, and keeps custom ones in place', () => {
    for (const from of [3, 4]) {
      const saved = v3();
      const swap = saved.find(t => t.id === 'swap')!;
      swap.optional.reverse();
      swap.optional.unshift({ id: 'mine', label: 'Mine', role: 'secondary' });
      upgradeTypes(saved, defaults(), from);
      const ids = swap.optional.filter(f => f.role === 'secondary').map(f => f.id.replace('sw_', ''));
      expect(ids).toEqual(['mine', 'airtime_bal', 'mpesa_bal', 'fuliza_limit', 'mshwari_limit', 'kcb_limit', 'fdn1', 'fdn2', 'regdate', 'mpesa_txn1', 'mpesa_txn2', 'bundle', 'bundle_plan', 'storo']);
      expect(swap.required.find(f => f.id === 'sw_callno')?.phone).toBe(true);
    }
  });

  it('moves Alternative Number and Last Bundle Purchase to where SAKA asks for them', () => {
    for (const from of [3, 5]) {
      const saved = v3();
      expect(saved.filter(t => t.optional.some(f => f.id.endsWith('_altno')))).toHaveLength(7);
      upgradeTypes(saved, defaults(), from);
      expect(saved.filter(t => t.optional.some(f => f.id.endsWith('_altno'))).map(t => t.id)).toEqual(['pooled']);
      for (const [id, prefix] of [['swap', 'sw'], ['unbar', 'unb'], ['startkey', 'sk'], ['mpesa_unsuspend', 'mpu']]) {
        const ids = saved.find(t => t.id === id)!.optional.map(f => f.id);
        expect(ids.indexOf(`${prefix}_bundle`), id).toBe(ids.indexOf(`${prefix}_bundle_plan`) - 1);
      }
    }
  });

  it('changes nothing the second time', () => {
    const saved = v3();
    upgradeTypes(saved, defaults(), 3);
    expect(upgradeTypes(saved, defaults(), 26)).toBe(false);
  });

  it('shortens the PIN buttons and puts PIN Reset first, but keeps the agent’s own wording and buttons', () => {
    const start = () => defaults().find(t => t.id === 'startkey')!;
    const old = start();
    const [reset, manager] = old.diyActions!;
    const mine = { id: 'mine', label: 'Mine', adviceText: 'Mine' };
    old.diyActions = [{ ...manager!, label: 'DIY PIN Manager (*334#)' }, mine, { ...reset!, label: 'PIN Reset (Secondary No.)', adviceText: 'Educated on *334# M-PESA PIN reset via Secondary Number', smsId: 'sms_pin_secondary_334' }];
    expect(upgradeTypes([old], [start()], 25)).toBe(true);
    expect(old.diyActions.map(d => d.label)).toEqual(['PIN Reset', 'Mine', 'PIN Manager']);
    expect(old.diyActions[0]).toMatchObject({ adviceText: 'Educated on *334# M-PESA PIN reset', smsId: 'sms_pin_forgot_334' });
    old.diyActions[0]!.label = 'Reset it';
    old.diyActions.reverse();
    expect(upgradeTypes([old], [start()], 26)).toBe(false);
    expect(old.diyActions.map(d => d.label)).toEqual(['PIN Manager', 'Mine', 'Reset it']);
  });
});

describe('till PUK vetting', () => {
  it('covers the merchant groups, with referrals for the rest', () => {
    const own = config.types.find(t => t.id === 'till_puk')!;
    const agg = config.types.find(t => t.id === 'till_puk_aggregated')!;
    expect(own.required.filter(f => f.role === 'primary')).toHaveLength(4);
    expect(agg.required.filter(f => f.role === 'primary')).toHaveLength(4);
    for (const t of [own, agg]) {
      const rules = t.optional.filter(f => f.itemType === 'policy');
      expect(rules).toHaveLength(4);
      expect(rules.every(r => r.violationAdvice)).toBe(true);
    }
  });

  it('adds the calling number first in Agent Reversal for an older setup', () => {
    const saved = defaults();
    const agent = saved.find(t => t.id === 'agent_reversal')!;
    agent.required.shift();
    upgradeTypes(saved, defaults(), 7);
    expect(agent.required[0]).toMatchObject({ id: 'ar_callno', caller: true, role: 'identifier' });
  });
});

describe('version 9: short notes and the Decline button', () => {
  const v8 = () => {
    const saved = defaults();
    const swap = saved.find(t => t.id === 'swap')!, start = saved.find(t => t.id === 'startkey')!;
    swap.optional.push({ id: 'sw_call_agent', label: 'Agent Line // Verified Modifier', role: 'action', itemType: 'action', compactChip: true, attachTo: 'sw_callno' });
    start.optional.push({ id: 'sk_call_pooled_behalf', label: 'Pooled // On Behalf', role: 'policy', itemType: 'policy', compactChip: true, attachTo: 'sk_callno' });
    swap.outcomes = [{ id: 'swap_done', label: 'Swap Completed', line1Text: 'x', isDefault: true }, { id: 'swap_advised', label: 'Advised Only', line1Text: 'y' }];
    for (const t of saved) {
      for (const { from, to } of t.commentEdits ?? []) t.comments = t.comments!.map(c => (c === to ? from : c));
      delete t.commentEdits; delete t.shortName; delete t.passedNote; delete t.retired;
      for (const f of [...t.required, ...t.optional]) {
        if (f.was) f.label = f.was[0]!;
        delete f.short; delete f.noteText; delete f.was;
      }
      t.optional = t.optional.filter(f => f.since !== 9);
    }
    return saved;
  };

  it('brings an untouched version 8 setup level', () => {
    const saved = v8();
    upgradeTypes(saved, defaults(), 8);
    for (const t of saved) {
      const def = defaults().find(d => d.id === t.id)!;
      expect([t.shortName, t.passedNote, t.comments], t.id).toEqual([def.shortName, def.passedNote, def.comments]);
      expect(t.optional, t.id).toEqual(def.optional);
      expect(t.required, t.id).toEqual(def.required);
    }
    expect(saved.find(t => t.id === 'swap')!.outcomes).toEqual([]);
    expect(upgradeTypes(saved, defaults(), 25)).toBe(false);
  });

  it('keeps the names, advice, comments, outcomes and types the user made', () => {
    const saved = v8();
    const swap = saved.find(t => t.id === 'swap')!;
    swap.name = 'Kadi Mpya';
    swap.required.find(f => f.id === 'sw_yob')!.label = 'Born';
    swap.optional.find(f => f.id === 'sw_call_72h')!.violationAdvice = 'My advice';
    swap.comments!.push('See Retail Centre about it');
    swap.outcomes!.push({ id: 'mine', label: 'Mine', line1Text: 'mine' });
    const own: VettingType = { id: 'own', name: 'Own', required: [{ id: 'z', label: 'Calling Number' }], optional: [] };
    saved.push(structuredClone(own));
    upgradeTypes(saved, defaults(), 8);
    expect([swap.name, swap.shortName]).toEqual(['Kadi Mpya', undefined]);
    expect(swap.required.find(f => f.id === 'sw_yob')).toMatchObject({ label: 'Born' });
    expect(swap.required.find(f => f.id === 'sw_yob')!.short).toBeUndefined();
    expect(swap.optional.find(f => f.id === 'sw_call_72h')!.noteText).toBeUndefined();
    expect(swap.comments).toContain('See Retail Centre about it');
    expect(swap.outcomes!.map(o => o.id)).toEqual(['mine']);
    expect(saved.find(t => t.id === 'own')).toEqual(own);
  });
});

it('version 10 takes the SAKA hints off saved labels, but keeps the names the user gave', () => {
  const saved = defaults();
  const swap = saved.find(t => t.id === 'swap')!;
  const field = (id: string) => swap.optional.find(f => f.id === id)!;
  field('sw_kcb_limit').label = 'KCB M-PESA Limit // SAKA CBS';
  field('sw_fuliza_limit').label = 'My Fuliza // SAKA CBS';
  delete field('sw_kcb_limit').was;
  upgradeTypes(saved, defaults(), 9);
  expect([field('sw_kcb_limit').label, field('sw_fuliza_limit').label]).toEqual(['KCB M-PESA Limit', 'My Fuliza // SAKA CBS']);
  expect(defaults().flatMap(t => [...t.required, ...t.optional]).filter(f => /SAKA/.test(f.label))).toEqual([]);
});

it('turns a saved Paybill type into contacts, and deletes only its old fields', () => {
  const saved = defaults();
  const mine = saved.find(t => t.contacts)!;
  const settings = mine.contacts;
  delete mine.contacts;
  mine.required = [{ id: 'pbr_srno', label: 'SR Number' }, { id: 'pbr_amount', label: 'Renamed' }];
  mine.optional = [{ id: 'pbr_merchantphone', label: 'Merchant' }, { id: 'my_own', label: 'My own' }];
  mine.diyActions = [{ id: 'diy_paybill_merchant_sms', label: 'x', adviceText: 'x' }];
  const others = structuredClone(saved.filter(t => t !== mine));
  expect(upgradeTypes(saved, defaults(), 11)).toBe(true);
  expect([mine.contacts, mine.required, mine.optional.map(f => f.id), mine.diyActions]).toEqual([settings, [], ['my_own'], []]);
  expect(saved.filter(t => t !== mine)).toEqual(others);
});

it('adds a new contacts setting to a saved type and keeps the rest', () => {
  const saved = defaults();
  const mine = saved.find(t => t.contacts)!;
  delete mine.contacts!.smsNoCode;
  mine.contacts!.about = 'As it said before';
  mine.contacts!.sms = 'my_sms';
  expect(upgradeTypes(saved, defaults(), 12)).toBe(true);
  expect(mine.contacts).toMatchObject({ sms: 'my_sms', smsNoCode: 'sms_paybill_contact', about: expect.stringContaining('Organizations you save') });
});

it('version 23 connects airtime to View 360, and says what the Paybill contacts are for', () => {
  const saved = defaults();
  const airtime = () => saved.flatMap(t => t.optional).filter(f => f.id.endsWith('_airtime_bal'));
  for (const f of airtime()) delete f.v360;
  const contacts = saved.find(t => t.contacts)!.contacts!;
  delete contacts.about;
  expect(upgradeTypes(saved, defaults(), 22)).toBe(true);
  expect(airtime().map(f => f.v360)).toEqual(Array(4).fill('airtimeBalance'));
  expect(saved.find(t => t.contacts)!.contacts!.about).toBeTruthy();
});

it('version 14 takes Location Blank out of saved types', () => {
  const saved = defaults();
  const swap = saved.find(t => t.id === 'swap')!;
  const start = saved.find(t => t.id === 'startkey')!;
  swap.optional.push({ id: 'sw_call_blank', label: 'Location Blank // Trace Error', role: 'policy' });
  start.optional.push({ id: 'sk_call_blank', label: 'Location Blank // Trace Error', role: 'policy' });
  expect(upgradeTypes(saved, defaults(), 13)).toBe(true);
  expect(saved).toEqual(defaults());
});

it('version 16 adds the new swap reasons in place and corrects the swaps wording, but not the user\'s own', () => {
  const added = ['sw_call_not_saf', 'swap_aon_2d', 'swap_high_alert', 'swap_roam', 'swap_diverts', 'swap_failed_twice'];
  const old = () => {
    const saved = defaults();
    const swap = saved.find(t => t.id === 'swap')!;
    swap.optional = swap.optional.filter(f => !added.includes(f.id));
    const rule = swap.optional.find(f => f.id === 'sw_call_2swaps')!;
    Object.assign(rule, { label: rule.was![0], noteText: rule.noteWas![0], info: 'old', violationAdvice: 'old' });
    delete rule.was;
    delete rule.noteWas;
    return { saved, rule };
  };
  const plain = old();
  expect(upgradeTypes(plain.saved, defaults(), 15)).toBe(true);
  expect(plain.saved).toEqual(defaults());

  const own = old();
  Object.assign(own.rule, { label: 'My limit', noteText: 'My note', info: 'My info' });
  upgradeTypes(own.saved, defaults(), 15);
  expect(own.rule).toMatchObject({ label: 'My limit', noteText: 'My note', info: 'My info' });
});

it('version 19 adds and updates the short hover texts, but not to a reason the user renamed', () => {
  const saved = defaults();
  const optional = saved.find(t => t.id === 'swap')!.optional;
  for (const f of saved.flatMap(t => t.optional)) delete f.tip;
  optional.find(f => f.id === 'swap_whitelist')!.tip = 'old';
  expect(upgradeTypes(saved, defaults(), 18)).toBe(true);
  expect(saved).toEqual(defaults());

  const mine = optional.find(f => f.id === 'swap_golden')!;
  delete mine.tip;
  mine.label = 'My reason';
  upgradeTypes(saved, defaults(), 16);
  expect(mine.tip).toBeUndefined();
});

describe('DIY buttons', () => {
  const chip = (types: VettingType[], id: string) => types.flatMap(t => t.diyActions ?? []).find(d => d.id === id)!;
  const saved = () => {
    const types = structuredClone(config.types) as unknown as VettingType[];
    delete chip(types, 'diy_hakikisha').smsId;
    Object.assign(chip(types, 'diy_stop_promo_456'), { label: 'Stop Promo SMS (*456*9#)', adviceText: 'My own note' });
    return types;
  };
  const defaults = config.types as unknown as VettingType[];
  it('links the Hakikisha SMS once, and keeps the user\'s own wording', () => {
    const types = saved();
    expect(upgradeTypes(types, defaults, 19)).toBe(true);
    expect(chip(types, 'diy_hakikisha').smsId).toBe('sms_hakikisha_stop');
    expect(chip(types, 'diy_stop_promo_456')).toMatchObject({ label: 'Stop Promo SMS (*456#)', adviceText: 'My own note' });
    const later = saved();
    upgradeTypes(later, defaults, 20);
    expect(chip(later, 'diy_hakikisha').smsId).toBeUndefined();
  });
});

it('version 21 puts Pooled first among the reasons for the line to swap', () => {
  const saved = defaults();
  const swap = saved.find(t => t.id === 'swap')!;
  swap.optional = swap.optional.filter(f => f.id !== 'swap_pooled');
  expect(upgradeTypes(saved, defaults(), 20)).toBe(true);
  expect(swap.optional.find(f => f.attachTo === 'sw_msisdn' && f.compactChip)!.id).toBe('swap_pooled');
  expect(saved).toEqual(defaults());
});

it('version 22 moves reasons that were added at the end back to their places', () => {
  const saved = defaults();
  const swap = saved.find(t => t.id === 'swap')!;
  const pooled = swap.optional.findIndex(f => f.id === 'swap_pooled');
  swap.optional.push(...swap.optional.splice(pooled, 1));
  expect(upgradeTypes(saved, defaults(), 21)).toBe(true);
  expect(saved).toEqual(defaults());
});

it('puts the most used types first, and the user\'s own types after them', () => {
  const ids = (types: { id: string }[]) => types.map(t => t.id);
  expect(ids(defaults())).toEqual(['swap', 'startkey', 'pooled', 'paybill_reversal', 'pin_unlock', 'sim_upgrade', 'puk', 'bar_self', 'bar_thirdparty',
    'agent_reversal', 'till_notif_replacement', 'airtime_reversal', 'agent_personal', 'mpesa_suspend', 'mpesa_unsuspend', 'general', 'till_puk',
    'reversal', 'till_puk_aggregated', 'unbar']);
  const mine = (id: string): VettingType => ({ ...defaults()[0]!, id, name: id });
  const saved = [mine('zebra'), ...defaults().filter(t => t.id !== 'puk').reverse(), mine('apple')];
  sortTypes(saved, defaults());
  expect(ids(saved)).toEqual([...ids(defaults()).filter(id => id !== 'puk'), 'zebra', 'apple']);
});

describe('version 25, Idle calling number', () => {
  const OLD = {
    tip: 'Calling number not active on IN-Data, refer to RC.',
    info: '[SAKA SCEK-0002 / SSCB-0006]\nCalling number must be active on IN-Data (Active or Expiry status). If terminated or inactive, decline swap.',
    noteText: 'Declined, calling no. not active on IN data, visit RC'
  };
  const old = (mine: object = {}) => {
    const saved = defaults();
    const swap = saved.find(t => t.id === 'swap')!;
    swap.optional = swap.optional.filter(f => f.id !== 'sw_call_idle');
    const rule = swap.optional.find(f => f.id === 'sw_call_inactive')!;
    delete rule.noteWas;
    Object.assign(rule, OLD, mine);
    return { saved, rule };
  };

  it.each([22, 24])('adds the reason next to Not Active and corrects its wording, from version %i', from => {
    const { saved } = old();
    expect(upgradeTypes(saved, defaults(), from)).toBe(true);
    expect(saved.find(t => t.id === 'swap')!.optional.map(f => f.id)).toEqual(defaults().find(t => t.id === 'swap')!.optional.map(f => f.id));
    const rule = saved.find(t => t.id === 'swap')!.optional.find(f => f.id === 'sw_call_inactive')!;
    expect(rule.noteText).toBe('Declined, calling no. not active on IN data, visit RC or agent');
    expect(rule.info).not.toMatch(/Expiry/);
    expect(rule.tip).toMatch(/agent line/);
  });

  it('keeps what the user wrote', () => {
    const mine = { label: 'My label', tip: 'My tip', info: 'My info', noteText: 'My note' };
    const { saved, rule } = old(mine);
    upgradeTypes(saved, defaults(), 24);
    expect(rule).toMatchObject(mine);
  });

  it('does not bring the reason back once it was deleted', () => {
    const { saved } = old();
    upgradeTypes(saved, defaults(), 25);
    expect(saved.find(t => t.id === 'swap')!.optional.some(f => f.id === 'sw_call_idle')).toBe(false);
  });
});
