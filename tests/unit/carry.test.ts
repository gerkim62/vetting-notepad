import { describe, expect, it } from 'vitest';
import { answerKey, carryOver, type FormAnswers } from '../../src/lib/carry.js';

const same = { about: [['aLine', 'bLine']], answers: [['aName', 'bName'], ['aBalance', 'bBalance']] };
const form = (ids: string[], values: Record<string, string> = {}, status: Record<string, string> = {}): FormAnswers => ({ ids: new Set(ids), values, status });
const A = ['aLine', 'aName', 'aBalance'], B = ['bLine', 'bName'];
const run = (from: FormAnswers, to: FormAnswers, before: Record<string, string> = {}) =>
  carryOver(from, to, same, new Map(Object.entries(before))).map(c => [c.id, c.value, c.status]);

describe('answers that come along to another type', () => {
  it('fills empty fields the other type also has, with how they went', () => {
    expect(run(form(A, { aLine: '0700000001', aName: 'JANE DOE', aBalance: '50' }, { aName: 'failed' }), form(B)))
      .toEqual([['bLine', '0700000001', null], ['bName', 'JANE DOE', 'failed']]);
  });

  it('leaves alone what was answered or failed there', () => {
    expect(run(form(A, { aName: 'JANE DOE' }), form(B, { bName: 'JANE' }))).toEqual([]);
    expect(run(form(A, { aName: 'JANE DOE' }), form(B, {}, { bName: 'failed' }))).toEqual([]);
  });

  it('follows a later change, but not into a field the agent changed or emptied since', () => {
    const from = form(A, { aName: 'JANE ROE' });
    const before = { bName: answerKey('JANE DOE', null) };
    expect(run(from, form(B, { bName: 'JANE DOE' }), before)).toEqual([['bName', 'JANE ROE', null]]);
    expect(run(from, form(B, { bName: 'ANN' }), before)).toEqual([]);
    expect(run(from, form(B, { bName: '' }), before)).toEqual([]);
  });

  it('shares nothing when the forms are about different lines, however the line is written', () => {
    const from = form(A, { aLine: '0700000001', aName: 'JANE DOE' });
    expect(run(from, form(B, { bLine: '0700000002' }))).toEqual([]);
    expect(run(from, form(B, { bLine: '254700000001' }))).toEqual([['bName', 'JANE DOE', null]]);
  });
});
