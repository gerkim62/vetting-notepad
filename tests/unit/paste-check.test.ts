import { describe, expect, it } from 'vitest';
import { pasteProblem } from '../../src/lib/paste-check.js';

describe('paste check', () => {
  it.each([
    [{ phone: true }, '0712 345 678', '+254 712-345678'],
    [{ kind: 'id' }, '1234567', 'A1234567'],
    [{ kind: 'year' }, '1990', ' 2001 '],
    [{ kind: 'serial' }, '89254021000000000001', '639020000000001'],
    [{ kind: 'money' }, 'KES 1,540.75', '712345678'],
    [{ kind: 'name' }, "JANE O'DOE", 'Ng Li'],
    [{}, 'anything', '0712345678']
  ] as const)('accepts what fits %o', (field, a, b) => {
    expect([pasteProblem(field, a), pasteProblem(field, b)]).toEqual(['', '']);
  });

  it.each([
    [{ phone: true }, '12345678', 'Not a phone number'],
    [{ kind: 'id' }, '0712345678', 'Not an ID number'],
    [{ kind: 'year' }, '14/03/1990', 'Not a year'],
    [{ kind: 'serial' }, '0712345678', 'Not a SIM serial'],
    [{ kind: 'money' }, '0712345678', 'Looks like a phone'],
    [{ kind: 'money' }, 'hello', 'Not an amount'],
    [{ kind: 'name' }, '12345678', 'Not a name']
  ] as const)('stops a clear mismatch %o', (field, text, reason) => {
    expect(pasteProblem(field, text)).toBe(reason);
  });
});
