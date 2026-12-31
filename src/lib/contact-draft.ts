import { contactPhone, nameKey, sameName, type Contact, type ContactBook } from './contacts.js';
import { parseMpesaTxnText } from './parser.js';
import { codesIn, isCode, phonesIn } from './pick.js';

/** What is in the boxes of a type with saved contacts. */
export interface Draft {
  codes: string[];
  org: string;
  phones: string[];
  paybill: string;
  /** What is still being typed in the two boxes that hold several values. */
  codeText: string;
  phoneText: string;
  /** The saved contact whose name is being changed. */
  from: string;
  /** Whether this message carries the paybill number. The number is kept either way. */
  inSms: boolean;
}

export interface Found { codes: string[]; phones: string[]; paybill: string; org: string }
/** What can be done with the draft's organization. */
export type SaveState = 'none' | 'save' | 'saved' | 'update' | 'rename';

export const emptyDraft = (): Draft => ({ codes: [], org: '', phones: [], paybill: '', codeText: '', phoneText: '', from: '', inSms: false });
export const sameDraft = (a: Draft, b: Draft): boolean => JSON.stringify(a) === JSON.stringify(b);
// A switch that was flicked is not something typed, so it leaves the draft blank.
export const isBlank = (d: Draft): boolean => sameDraft({ ...d, from: '', inSms: false }, emptyDraft());

const union = (a: string[], b: string[]): string[] => [...new Set([...a, ...b])];
const oneLine = (text: string): string => text.replace(/\s+/g, ' ').trim();
export const LONGEST_NAME = 60;

/** "A", "A or B", "A, B or C". */
export const listed = (all: string[], word: string): string =>
  (all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} ${word} ${all.at(-1) ?? ''}`);

/** One short line that a person copied or typed, and not a message or a note. */
const SHORT_LINE = 40;

/** A word that names a number. It is not the name of the organization. */
const LABEL_WORD = /^(?:tel|telephone|phone|mobile|cell|cellphone|contact|call|line|no|number|nos|numbers|msisdn|till|store|shop|agent|paybill|pay\s*bill|business|dial|hotline|helpline)$/i;

/**
 * A till, store, shop or agent number is the same short code as a paybill number, and goes in the same box.
 * The words are those of the form labels of VetPad: "Agent / Store / Till Number", "Till Number to Swap",
 * "Store / Head Office Number". No recording of a Paybill or M-PESA Reversal call was available, so this
 * list does not come from copied text yet. Such a recording can still show that a word is missing.
 */
const SHORTCODE = /\b(?:pay\s*bill|business|till|store|shop|agent|merchant)(?:\s*(?:no|number))?\.?\s*:?\s*(\d{5,7})\b/i;

/** How the transaction list of View 360 shows a row: the code, then the type, then the other party. */
const V360_ROW = /^[A-Z][A-Z0-9]{9}\s+(?:.+?)\s+-\s+(\p{L}[^\n]*)$/iu;

/** The first run of digits that can be a number of its own. The name of a number is in front of it. */
const NUMBER_RUN = /(?<![\p{L}&.])(?:\+?254|0)?\d[\d\s().-]{4,}/u;

/** The codes, phones, paybill number and organization in anything that was copied. */
export function findParts(text: string): Found {
  const flat = oneLine(text);
  const codes = codesIn(text);
  const transactions = codes.length ? parseMpesaTxnText(text)?.transactions ?? [] : [];
  // What the customer typed as the account, and the customer's own number, are not the organization's phone.
  const rest = text
    .replace(/\b(?:for\s+)?acc(?:oun)?t(?:\s*(?:no|number))?\.?\s*:?\s*\S+/gi, ' ')
    .replace(/\b(?:calling|caller|customer|affected)[^:\n]{0,24}:[^\n]*/gi, ' ')
    .replace(/ksh\.?\s*[\d,.]+/gi, ' ');
  const scanned = phonesIn(rest);
  const bare = flat.replace(/[\s().-]/g, '');
  /*
   * View 360 shows almost all of its numbers without the first 0, so the whole of a copied number is one too.
   * `phonesIn` stays strict, because all 20 types use it and a run of digits inside a message is not a number.
   * Nine digits that start with 1 can also be an amount. That is accepted: this screen has no amount box, it
   * only happens when nothing else was found, and the number is shown as a chip that the agent can remove.
   */
  const phones = !codes.length && !scanned.length && /^[17]\d{8}$/.test(bare) ? [`0${bare}`] : scanned;
  const isShort = !/\n/.test(text.trim()) && flat.length <= SHORT_LINE;
  // As View 360 shows who was paid: the number first, then the name.
  const pair = /^(\d{5,7})\s*-\s*(\p{L}.*)$/u.exec(flat);
  const paybill = pair?.[1] ?? /(?:pay\s*bill|business)(?:\s*(?:no|number))?\.?\s*:?\s*(\d{5,7})\b/i.exec(flat)?.[1]
    // A short line with no code only, so that the transaction of a message still gives its own number.
    ?? (!codes.length && isShort ? SHORTCODE.exec(flat)?.[1] : undefined)
    ?? (/^\d{5,7}$/.test(flat) ? flat : transactions.map(t => t.recipientNumber).find(n => /^\d{5,7}$/.test(n)) ?? '');
  const labelled = /^\s*(?:organi[sz]ation|company|merchant|business name)\s*:\s*(\S.*)$/im.exec(text)?.[1] ?? '';
  // A row of the View 360 list that no message parser knows. The other party is after the dash.
  const row = codes.length === 1 && transactions.length === 0 ? V360_ROW.exec(flat)?.[1]?.trim() ?? '' : '';
  // The words in front of the first number name that number. A name beside a phone must not be lost.
  const head = oneLine(flat.replace(SHORTCODE, ' ').split(NUMBER_RUN)[0] ?? '').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}&.]+$/gu, '');
  const named = (phones.length > 0 || paybill !== '') && isShort && /\p{L}{2}/u.test(head) && !LABEL_WORD.test(head) ? head : '';
  const isPlain = !codes.length && !phones.length && !paybill && /\p{L}{2}/u.test(flat) && isShort;
  const org = pair?.[2] ?? transactions.map(t => t.recipientName).find(Boolean) ?? (labelled || row || named || (isPlain ? flat : ''));
  return { codes, phones, paybill, org: oneLine(org).slice(0, LONGEST_NAME) };
}

/** Whether a changed name still looks like the old one, so that it is a correction and not another organization. */
function stillNamed(old: string, text: string): boolean {
  const a = nameKey(old), b = nameKey(text);
  let start = 0, end = 0;
  while (start < Math.min(a.length, b.length) && a[start] === b[start]) start++;
  while (end < Math.min(a.length, b.length) - start && a.at(-1 - end) === b.at(-1 - end)) end++;
  return (start + end) * 2 >= a.length;
}

const drop = (d: Draft, old: Contact): Draft => ({
  ...d, from: '', phones: d.phones.filter(p => !old.phones.includes(p)), paybill: d.paybill === old.paybill ? '' : d.paybill
});
const contactOf = (d: Draft, book: ContactBook): Contact | undefined => book.contacts.find(c => c.id === d.from) ?? sameName(book, d.org);

/** The organization's name was typed. Another name must never keep the phones of the last one. */
export function typeOrg(d: Draft, book: ContactBook, org: string): Draft {
  const next = { ...d, org, from: '' };
  const old = contactOf(d, book), now = sameName(book, org);
  if (!old || now?.id === old.id) return next;
  return !now && stillNamed(old.name, org) ? { ...next, from: old.id } : drop(next, old);
}

/** Puts in a saved organization. Phones that were added by hand stay. */
export function pickContact(d: Draft, book: ContactBook, contact: Contact): Draft {
  const old = contactOf(d, book);
  const own = old && old.id !== contact.id ? drop(d, old) : d;
  return { ...own, from: '', org: contact.name, phones: union(contact.phones, own.phones), paybill: contact.paybill || own.paybill };
}

/** Adds what was pasted to what is there. Only the name of the organization can take the place of another one, and only in its own box. */
export function addParts(d: Draft, book: ContactBook, found: Found, isOrgBox: boolean): Draft {
  let next = { ...d, codes: union(d.codes, found.codes), phones: union(d.phones, found.phones) };
  if (found.org && (isOrgBox || !d.org.trim())) next = typeOrg(next, book, found.org);
  if (found.paybill) next.paybill = found.paybill;
  const saved = sameName(book, next.org) ?? (next.org.trim() ? undefined : withPaybill(book, found.paybill));
  return saved && (found.org || found.paybill) && (next.org !== d.org || !next.org) ? pickContact(next, book, saved) : next;
}
const withPaybill = (book: ContactBook, paybill: string): Contact | undefined => book.contacts.find(c => paybill !== '' && c.paybill === paybill);

const typedPhone = (text: string): string => {
  const phone = contactPhone(text);
  // Five to seven digits are a paybill or till number.
  return /^\d{5,7}$/.test(phone) ? '' : phone;
};
const PARTS = /[\s,;&/+]+/;

/** Moves finished codes out of the typed text. Ten characters are a whole code, so nothing has to be pressed after it. */
export function finishCodes(d: Draft): Draft {
  const parts = d.codeText.split(PARTS).filter(Boolean);
  const good = parts.map(p => p.toUpperCase()).filter(isCode);
  if (good.length === 0) return parts.length ? d : { ...d, codeText: '' };
  return { ...d, codes: union(d.codes, good), codeText: parts.filter(p => !isCode(p.toUpperCase())).join(' ') };
}

/** The same for phones. While typing, only a full number is finished: a short one may still be growing. */
export function finishPhones(d: Draft, isTyping: boolean): Draft {
  const text = d.phoneText.trim();
  if (!text) return { ...d, phoneText: '' };
  if (isTyping && !/[,;/&]\s*$/.test(d.phoneText)) {
    const phone = contactPhone(text);
    return /^0\d{9}$/.test(phone) ? { ...d, phones: union(d.phones, [phone]), phoneText: '' } : d;
  }
  const parts = text.split(/\s*(?:[,;/&\n]|\bor\b)\s*/i).filter(Boolean);
  const good = parts.flatMap(p => { const phone = typedPhone(p); return phone ? [phone] : phonesIn(p); });
  if (good.length === 0) return d;
  return { ...d, phones: union(d.phones, good), phoneText: parts.filter(p => !typedPhone(p) && !phonesIn(p).length).join(', ') };
}

export function saveState(d: Draft, book: ContactBook): SaveState {
  if (!nameKey(d.org) || d.phones.length === 0) return 'none';
  const same = sameName(book, d.org);
  if (!same) return book.contacts.some(c => c.id === d.from) ? 'rename' : 'save';
  const isEqual = same.name === oneLine(d.org) && same.paybill === d.paybill.trim() && [...same.phones].sort().join() === [...d.phones].sort().join();
  return isEqual ? 'saved' : 'update';
}

/** The saved organizations to choose from, and whether they are a guess. None once one is in the boxes. */
export function choices(d: Draft, book: ContactBook, all: Contact[]): { list: Contact[]; isGuess: boolean } {
  if (d.from || (sameName(book, d.org) && d.phones.length > 0)) return { list: [], isGuess: false };
  const key = nameKey(d.org), number = key || d.paybill.trim();
  const hit = (c: Contact): boolean => {
    const name = nameKey(c.name);
    return (key !== '' && (name.includes(key) || (name.length > 3 && key.includes(name)))) || c.phones.some(p => p.includes(number))
      || (c.paybill !== '' && c.paybill.startsWith(number));
  };
  const starts = (c: Contact): number => Number(nameKey(c.name).startsWith(key));
  if (number) return { list: all.filter(hit).sort((a, b) => starts(b) - starts(a)), isGuess: true };
  const owners = all.filter(c => c.phones.some(p => d.phones.includes(p)));
  return owners.length ? { list: owners, isGuess: true } : { list: all, isGuess: false };
}
