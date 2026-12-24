import { describe, expect, it } from 'vitest';
import { VetTrace, timeBand } from '../../src/lib/vet-trace.js';

const form = (filled: string[], failed: string[] = []) => ({ shown: ['a', 'b', 'c', 'd'], filled: new Set(filled), failed: new Set(failed) });
const said = (t: VetTrace, filled: string[], failed: string[] = []) =>
  t.finish('swap', form(filled, failed)).counts.map(c => `${c.group}/${c.id}/${c.action}`);

describe('tracing a vet', () => {
  it('has a band for every time', () => {
    expect([0, 59, 60, 119, 120, 239, 240, 599, 600, 99999].map(s => timeBand(s * 1000)))
      .toEqual(['under1', 'under1', '1to2', '1to2', '2to4', '2to4', '4to10', '4to10', 'over10', 'over10']);
  });
  it('starts with the first thing that happens in that form', () => {
    let now = 0;
    const t = new VetTrace(() => now);
    t.fill('swap', 'a', 'from360');
    now = 90_000;
    t.fill('key', 'a', 'from360');
    t.touch('swap', 'b', 'typed');
    now = 130_000;
    expect(said(t, ['a', 'b'])).toContain('time/swap/2to4');
    expect(t.finish('key', form(['a'])).counts).toContainEqual({ group: 'time', id: 'key', action: 'under1' });
  });
  it('gives no time to a form that it did not see', () => {
    expect(said(new VetTrace(), [], ['a'])).toEqual(['trace/swap/vets', 'effort/typed0/vets', 'field/swap.a/failed']);
  });
  it('counts a change only after the field was finished', () => {
    const t = new VetTrace();
    t.touch('swap', 'a', 'typed'); t.touch('swap', 'a', 'typed');
    expect(said(t, ['a'])).not.toContain('field/swap.a/changed');
    t.settle('swap', 'a'); t.touch('swap', 'a', 'typed');
    t.fill('swap', 'b', 'from360'); t.touch('swap', 'b', 'typed');
    expect(said(t, ['a', 'b'])).toEqual(expect.arrayContaining(['field/swap.a/changed', 'field/swap.b/from360', 'field/swap.b/changed']));
  });
  it('compares only answers given by hand for the order', () => {
    const t = new VetTrace();
    t.fill('swap', 'd', 'from360'); t.fill('swap', 'c', 'fromnote');
    t.touch('swap', 'b', 'pasted'); t.touch('swap', 'a', 'typed');
    expect(said(t, ['a', 'b', 'c', 'd']).filter(x => x.endsWith('early'))).toEqual(['field/swap.b/early']);
    expect(said(t, ['b', 'c', 'd']).filter(x => x.endsWith('early'))).toEqual([]);
  });
  it('comes back with Undo, for everything or for one field', () => {
    const t = new VetTrace();
    t.touch('swap', 'a', 'typed'); t.settle('swap', 'a');
    const undoField = t.rememberField('swap', 'a');
    const undoNew = t.rememberField('swap', 'b');
    t.touch('swap', 'a', 'pasted'); t.touch('swap', 'b', 'pasted');
    undoField(); undoNew();
    const before = said(t, ['a', 'b']);
    expect(before).not.toContain('field/swap.a/changed');
    expect(before).not.toContain('field/swap.b/pasted');
    const undo = t.remember();
    t.reset();
    expect(said(t, ['a'])).not.toContain('field/swap.a/typed');
    undo();
    expect(said(t, ['a', 'b'])).toEqual(before);
  });
});
