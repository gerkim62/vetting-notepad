import { expect, it } from 'vitest';
import { tileSpans } from '../../src/lib/decline-rows.js';

it('leaves no row half empty', () => {
  expect([1, 2, 3, 4, 5].map(tileSpans)).toEqual([[6], [3, 3], [2, 2, 2], [3, 3, 3, 3], [2, 2, 2, 3, 3]]);
  for (let n = 1; n < 30; n++) {
    const spans = tileSpans(n);
    expect(spans).toHaveLength(n);
    let row = 0;
    for (const s of spans) { row += s; expect(row).toBeLessThanOrEqual(6); if (row === 6) row = 0; }
    expect(row).toBe(0);
  }
});
