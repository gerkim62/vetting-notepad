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

/**
 * Whether a decline reason still applies to the call in front of the agent. A reason carrying `onlyWhenDifferent`
 * is about a call made from a line other than the one being vetted, so it falls away once `attachTo` and the field
 * it names hold one and the same number: the customer cannot be calling from a line that is not active. While
 * either is still empty nothing is known yet, and the reason stays.
 */
export function reasonApplies(
  reason: { attachTo?: string; onlyWhenDifferent?: string },
  valueOf: (id: string) => string,
  same: (a: string, b: string) => boolean,
): boolean {
  const other = reason.onlyWhenDifferent;
  if (!other || !reason.attachTo) return true;
  const here = valueOf(reason.attachTo).trim();
  const there = valueOf(other).trim();
  return !here || !there || !same(here, there);
}
