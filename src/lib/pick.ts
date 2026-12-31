/** Finds M-PESA codes and phone numbers in whatever was copied: a message, a list, or a few words around them. */

/** Between two values in one box. Amounts have commas and notes split their lines at commas, so it is not a comma. */
export const AND = ' & ';

/** Ten letters or digits, starting with a letter. A code can have no digit at all. */
export const isCode = (text: string): boolean => /^[A-Z][A-Z0-9]{9}$/.test(text);

/**
 * The M-PESA codes in a text, each once. A code on its own, or right before "Confirmed", is taken as it is.
 * Anywhere else it needs a digit, so that a word such as "registered" is not taken for one.
 */
export function codesIn(text: string): string[] {
  const all = text.trim().toUpperCase();
  if (isCode(all)) return [all];
  const found = [...all.matchAll(/\b([A-Z][A-Z0-9]{9})\b(\s+CONFIRMED\b)?/g)];
  return [...new Set(found.flatMap(([, code = '', confirmed]) => (confirmed || /\d/.test(code) ? code : [])))];
}

/** The parts of a box that can hold several values, as typed: with commas, spaces or "&" between them. */
export const partsOf = (text: string): string[] => text.split(/[\s,;&/+]+/).filter(Boolean);

/** The full phone numbers in a text, each once, as 07…, 01… or a landline. */
export function phonesIn(text: string): string[] {
  const found = text.match(/(?<![\dA-Za-z*])(?:\+?254|0)(?:[\s.()-]{0,2}\d){8,9}(?![\d*])/g) ?? [];
  return [...new Set(found.map(n => n.replace(/\D/g, '').replace(/^254/, '0')).filter(n => /^0(\d{9}|[2-6]\d{7})$/.test(n)))];
}
