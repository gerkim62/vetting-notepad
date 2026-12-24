import { describe, expect, it } from 'vitest';
import { menuFor } from '../../src/lib/type-bar.js';
import { findTypes, slips } from '../../src/lib/type-search.js';
import config from '../../src/safaricom-vetting-config.json';

const { groups } = menuFor(config.types, config.typeMenu, config.types);
const types = groups.flat().map(t => ({ ...t, uses: config.typeMenu.tabs.includes(t.id) ? 10 : 0 }));
const first = (query: string) => types.find(t => t.id === findTypes(query, types)[0])?.short ?? '';

/** What people type, by the type they mean. */
const WANTED: Record<string, string[]> = {
  'SIM Swap': ['s', 'sim', 'ss', 'simswap', 'swap sim', 'sim swpa', 'simswp', 'lost sim', 'swap'],
  'Start Key': ['sk', 'strat', 'start key', 'forgot pin', 'customer forgot his pin', 'reset pin'],
  'PIN Unlock': ['pin', 'locked pin'],
  'PUK': ['puk', 'pukk'],
  'Till PUK': ['till puk'],
  'Till PUK (aggr.)': ['aggregated'],
  'M-PESA Reversal': ['mpesa', 'm-pesa rev', 'mpesa reversel', 'wrong number'],
  'Paybill Reversal': ['paybil', 'pay bill'],
  'Airtime Reversal': ['airtme', 'ar', 'reverse airtime'],
  'Agent Reversal': ['agent rev'],
  'Barring (owner)': ['bar', 'barrring', 'stolen line'],
  'Barring (3rd party)': ['3rd', 'third party', 'bar for someone else'],
  'Unbarring': ['unbar', 'unbaring', 'unblock line'],
  'M-PESA Suspend': ['freeze mpesa', 'susspend'],
  'Unsuspend': ['unsus'],
  'SIM Upgrade': ['upgrade', 'esim'],
  'Pooled Number': ['pooled', 'pol'],
  'General Enquiry': ['genral', 'inquiry'],
  '': ['zzz', '0711', 'xq'],
};

describe('the vetting type search', () => {
  it.each(Object.entries(WANTED))('finds "%s" the way people look for it', (name, queries) => {
    expect(Object.fromEntries(queries.map(q => [q, first(q)]))).toEqual(Object.fromEntries(queries.map(q => [q, name])));
  });

  it('puts the type that is used most first when several match equally well', () => {
    const two = [{ id: 'a', short: 'Line One', name: 'Line One' }, { id: 'b', short: 'Line Two', name: 'Line Two' }];
    expect(findTypes('line', two)).toEqual(['a', 'b']);
    expect(findTypes('line', two.map(t => ({ ...t, uses: t.id === 'b' ? 3 : 1 })))).toEqual(['b', 'a']);
  });

  it('counts two swapped letters as one mistake', () => {
    expect([slips('swpa', 'swap'), slips('swa', 'swap'), slips('', 'ab')]).toEqual([1, 1, 2]);
  });
});

describe('the vetting type menu', () => {
  it('offers every ready-made type once, under names that all differ', () => {
    const ids = config.typeMenu.groups.flat().map(t => t.id);
    expect([...ids].sort()).toEqual(config.types.map(t => t.id).sort());
    expect(new Set(types.map(t => t.short)).size).toBe(types.length);
  });

  it('shares only fields that exist, one per type', () => {
    const typeOf = new Map(config.types.flatMap(t => [...t.required, ...t.optional].map(f => [f.id, t.id] as const)));
    for (const list of [...config.typeMenu.same.about, ...config.typeMenu.same.answers]) {
      const owners = list.map(id => typeOf.get(id));
      expect(owners, list.join()).not.toContain(undefined);
      expect(new Set(owners).size, list.join()).toBe(list.length);
    }
  });

  it('keeps the names the user gave, puts their own types last and leaves out deleted ones', () => {
    const [tab, other] = config.typeMenu.tabs;
    const now = [...config.types.filter(t => t.id !== tab).map(t => (t.id === other ? { ...t, name: 'My name' } : t)), { id: 'own', name: 'Mine' }];
    const menu = menuFor(now, config.typeMenu, config.types);
    expect(menu.tabs.map(t => t.short)).toEqual(['My name', 'M-PESA Reversal']);
    expect(menu.groups.at(-1)!.map(t => t.short)).toEqual(['Mine']);
    expect(menu.groups.flat().some(t => t.id === tab)).toBe(false);
  });
});
