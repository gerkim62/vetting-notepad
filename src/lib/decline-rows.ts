/**
 * How many sixths of a row each of `count` tiles takes, so that every row is full: three to a row, and what is left over
 * is shared in halves. A single tile takes the whole row.
 */
export function tileSpans(count: number): number[] {
  if (count === 1) return [6];
  // One left over would be alone, so the last three share with it: two rows of two.
  const halves = [0, 4, 2][count % 3] ?? 0;
  return Array.from({ length: count }, (_, i) => (i < count - halves ? 2 : 3));
}
