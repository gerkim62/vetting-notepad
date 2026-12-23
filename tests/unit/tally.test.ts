import { describe, it, expect } from 'vitest';
import config from '../../src/safaricom-vetting-config.json';
import { tallySecondary } from '../../src/lib/tally.js';
import type { VettingField, VettingType } from '../../src/types/index.js';

const f = (id: string, extra: Partial<VettingField> = {}): VettingField => ({ id, label: id, role: 'secondary', ...extra });

describe('secondary question tally', () => {
  const optional = [f('a1', { group: 'g' }), f('a2', { group: 'g' }), f('b'), f('c'), f('contact', { role: 'identifier' }),
    f('rule', { role: 'policy', itemType: 'policy' }), f('todo', { role: 'action', itemType: 'action' }), f('x', { excludeFromCount: true })];

  it('counts a tied pair once, whether passed or failed', () => {
    expect(tallySecondary({ optional }, {}, { a1: '1', a2: '2' })).toEqual({ passed: 1, failed: 0, asked: 1 });
    expect(tallySecondary({ optional }, { a1: 'failed', a2: 'failed' }, {})).toEqual({ passed: 0, failed: 1, asked: 1 });
  });

  it('counts a half answered pair as asked but not passed', () => {
    expect(tallySecondary({ optional }, {}, { a1: '1' })).toEqual({ passed: 0, failed: 0, asked: 1 });
  });

  it('ignores contact numbers, policy flags, actions and excluded items', () => {
    const v = { contact: '0700000000', todo: 'Done', x: 'y' };
    expect(tallySecondary({ optional }, { rule: 'failed', todo: 'passed' }, v)).toEqual({ passed: 0, failed: 0, asked: 0 });
  });

  it('still counts custom items saved before roles existed', () => {
    expect(tallySecondary({ optional: [{ id: 'old', label: 'Old' }] }, {}, { old: 'yes' }).passed).toBe(1);
  });

  it('leaves out questions that cannot be asked, as a whole pair', () => {
    const v = { a1: '1', a2: '2', b: 'x' };
    expect(tallySecondary({ optional }, {}, v, it => it.group === 'g')).toEqual({ passed: 1, failed: 0, asked: 1 });
  });

  it('counts every secondary question in the shipped config, and nothing else', () => {
    for (const t of config.types as VettingType[]) {
      const values = Object.fromEntries(t.optional.map(i => [i.id, 'x']));
      const questions = new Set(t.optional.filter(i => i.role === 'secondary').map(i => i.group ?? i.id));
      expect(tallySecondary(t, {}, values).asked, t.id).toBe(questions.size);
    }
  });
});
