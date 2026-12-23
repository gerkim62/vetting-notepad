/** A saved organization that customers are sent to by SMS. */
export interface Contact {
  id: string;
  name: string;
  phone: string;
  /** Colour of the circle. Kept with the contact, so it never changes. */
  hue: number;
  /** How many times its SMS was copied. */
  uses: number;
}

export interface ContactBook {
  contacts: Contact[];
  /** Ids in the circles, in the order they are shown. */
  top: string[];
  /** The day the circles were last chosen. */
  day: string;
}

export const TOP_SIZE = 5;
const HUES = [150, 255, 20, 300, 200, 340, 275, 130];

export const emptyBook = (): ContactBook => ({ contacts: [], top: [], day: '' });

/** Letters and digits only, so that "im" finds "I&M". */
export const nameKey = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** The number without spaces and symbols, or '' when it is not a phone number. Short codes and landlines are allowed. */
export function contactPhone(text: string): string {
  const phone = text.trim().replace(/[\s().-]/g, '');
  return /^(\+?254|0)?\d{3,10}$/.test(phone) ? phone : '';
}

/** Ten letters or digits, starting with a letter. A code can have no digit at all. */
export const isCode = (text: string): boolean => /^[A-Z][A-Z0-9]{9}$/.test(text);

/**
 * The M-PESA code in a text, or ''. A code on its own, or right before "Confirmed", is taken as it is.
 * Anywhere else it needs a digit, so that a word such as "registered" is not taken for one.
 */
export function findCode(text: string): string {
  const all = text.trim().toUpperCase();
  if (isCode(all)) return all;
  const confirmed = /\b([A-Z][A-Z0-9]{9})\s+CONFIRMED\b/.exec(all)?.[1];
  return confirmed ?? (all.match(/\b[A-Z][A-Z0-9]{9}\b/g) ?? []).find(code => /\d/.test(code)) ?? '';
}

/** Up to four letters for the circle: "KPLC", "CB" for "Co-op Bank", "FA" for "Family". */
export function initials(name: string): string {
  const [first = '', second] = name.trim().split(/\s+/);
  if (/^[A-Z&]{2,4}$/.test(first)) return first;
  return (second ? first.slice(0, 1) + second.slice(0, 1) : first.slice(0, 2)).toUpperCase();
}

export const sameName = (book: ContactBook, name: string, except?: string): Contact | undefined =>
  book.contacts.find(c => c.id !== except && nameKey(c.name) === nameKey(name));

export function findContacts(book: ContactBook, query: string): Contact[] {
  const key = nameKey(query);
  if (!key) return [];
  const starts = (c: Contact) => Number(nameKey(c.name).startsWith(key));
  return book.contacts.filter(c => nameKey(c.name).includes(key) || c.phone.includes(key))
    .sort((a, b) => starts(b) - starts(a) || a.name.localeCompare(b.name));
}

export const topContacts = (book: ContactBook): Contact[] => book.top.flatMap(id => book.contacts.find(c => c.id === id) ?? []);
/** By name, so that a row never moves because it was used. */
export const otherContacts = (book: ContactBook): Contact[] =>
  book.contacts.filter(c => !book.top.includes(c.id)).sort((a, b) => a.name.localeCompare(b.name));

export function addContact(book: ContactBook, name: string, phone: string): Contact {
  const used = (hue: number) => book.contacts.filter(c => c.hue === hue).length;
  const hue = HUES.reduce((best, h) => (used(h) < used(best) ? h : best));
  const contact = { id: crypto.randomUUID(), name: name.trim(), phone, hue, uses: 0 };
  book.contacts.push(contact);
  if (book.top.length < TOP_SIZE) book.top.push(contact.id);
  return contact;
}

/** The most used of the rest takes the free circle. The other circles stay where they are. */
export function removeContact(book: ContactBook, id: string): void {
  book.contacts = book.contacts.filter(c => c.id !== id);
  const next = byUse(book).find(c => !book.top.includes(c.id));
  book.top = book.top.flatMap(x => (x === id ? next?.id ?? [] : x));
}

const byUse = (book: ContactBook): Contact[] => {
  const inTop = (c: Contact) => Number(book.top.includes(c.id));
  // On a tie the one that already has a circle keeps it.
  return [...book.contacts].sort((a, b) => b.uses - a.uses || inTop(b) - inTop(a));
};

/** Chooses the circles again, once at the start of a new day. Returns whether anything was changed. */
export function startDay(book: ContactBook, today: string): boolean {
  if (book.day === today) return false;
  book.day = today;
  const best = byUse(book).slice(0, TOP_SIZE).map(c => c.id);
  const coming = best.filter(id => !book.top.includes(id));
  const kept = book.top.flatMap(id => (best.includes(id) ? id : coming.shift() ?? []));
  book.top = [...kept, ...coming];
  return true;
}

export const dayOf = (date: Date): string => `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;

/** Reads what was saved or imported. Anything that is not a contact is left out. */
export function readBook(saved: unknown): ContactBook {
  if (!saved || typeof saved !== 'object' || !('contacts' in saved) || !Array.isArray(saved.contacts)) return emptyBook();
  const contacts: unknown[] = saved.contacts;
  const top: unknown = 'top' in saved ? saved.top : null;
  const day: unknown = 'day' in saved ? saved.day : null;
  const valid = contacts.filter((c): c is Contact => !!c && typeof c === 'object'
    && 'id' in c && typeof c.id === 'string' && 'name' in c && typeof c.name === 'string' && c.name.trim() !== ''
    && 'phone' in c && typeof c.phone === 'string' && contactPhone(c.phone) !== '')
    .map(c => ({ id: c.id, name: c.name, phone: c.phone, hue: Number(c.hue) || 0, uses: Number(c.uses) || 0 }));
  const ids = new Set(valid.map(c => c.id));
  return {
    contacts: valid,
    top: Array.isArray(top) ? [...new Set(top.filter((id): id is string => typeof id === 'string' && ids.has(id)))].slice(0, TOP_SIZE) : [],
    day: typeof day === 'string' ? day : ''
  };
}

/** Adds the contacts of a backup. A name that is already here keeps its own number; those are returned. */
export function mergeBook(book: ContactBook, incoming: ContactBook): Contact[] {
  const different: Contact[] = [];
  for (const c of incoming.contacts) {
    const mine = sameName(book, c.name);
    if (!mine) Object.assign(addContact(book, c.name, c.phone), { hue: c.hue, uses: c.uses });
    else if (mine.phone !== c.phone) different.push(c);
  }
  return different;
}
