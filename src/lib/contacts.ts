/** A saved organization that customers are sent to by SMS. */
export interface Contact {
  id: string;
  name: string;
  phones: string[];
  /** Paybill or till number. Can be empty. */
  paybill: string;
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

/**
 * The number without spaces and symbols, or '' when it is not a phone number. Short codes and landlines are allowed.
 * A number that was copied without its first 0 gets it back, because it goes to the customer as it is.
 */
export function contactPhone(text: string): string {
  const phone = text.trim().replace(/[\s().-]/g, '');
  if (!/^(\+?254|0)?\d{3,10}$/.test(phone)) return '';
  const without0 = /^(?:\+?254)?([1-7]\d{8})$/.exec(phone)?.[1];
  return without0 ? `0${without0}` : phone;
}

/** Up to four letters for the circle: "KPLC", "CB" for "Co-op Bank", "FA" for "Family". */
export function initials(name: string): string {
  const [first = '', second] = name.trim().split(/\s+/);
  if (/^[A-Z&]{2,4}$/.test(first)) return first;
  return (second ? first.slice(0, 1) + second.slice(0, 1) : first.slice(0, 2)).toUpperCase();
}

export const sameName = (book: ContactBook, name: string, except?: string): Contact | undefined =>
  book.contacts.find(c => c.id !== except && nameKey(c.name) === nameKey(name));

export const topContacts = (book: ContactBook): Contact[] => book.top.flatMap(id => book.contacts.find(c => c.id === id) ?? []);
/** By name, so that a row never moves because it was used. */
export const otherContacts = (book: ContactBook): Contact[] =>
  book.contacts.filter(c => !book.top.includes(c.id)).sort((a, b) => a.name.localeCompare(b.name));

export function addContact(book: ContactBook, name: string, phones: string[], paybill = ''): Contact {
  const used = (hue: number) => book.contacts.filter(c => c.hue === hue).length;
  const hue = HUES.reduce((best, h) => (used(h) < used(best) ? h : best));
  const contact = { id: crypto.randomUUID(), name: name.trim(), phones: [...phones], paybill, hue, uses: 0 };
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

/** Up to 4.3 a contact had one `phone`. */
function phonesOf(c: object): string[] {
  const saved: unknown[] = 'phones' in c && Array.isArray(c.phones) ? c.phones : 'phone' in c ? [c.phone] : [];
  return [...new Set(saved.flatMap(p => (typeof p === 'string' && contactPhone(p)) || []))];
}

/** As it is saved. The first phone is written the old way too, so that a backup also opens in 4.3 and earlier. */
export const savedBook = (book: ContactBook): object => ({ ...book, contacts: book.contacts.map(c => ({ ...c, phone: c.phones[0] })) });

/** Reads what was saved or imported. Anything that is not a contact is left out. */
export function readBook(saved: unknown): ContactBook {
  if (!saved || typeof saved !== 'object' || !('contacts' in saved) || !Array.isArray(saved.contacts)) return emptyBook();
  const contacts: unknown[] = saved.contacts;
  const top: unknown = 'top' in saved ? saved.top : null;
  const day: unknown = 'day' in saved ? saved.day : null;
  const valid = contacts.flatMap((c): Contact[] => {
    if (!c || typeof c !== 'object' || !('id' in c) || typeof c.id !== 'string' || !('name' in c) || typeof c.name !== 'string' || !c.name.trim()) return [];
    const phones = phonesOf(c);
    if (phones.length === 0) return [];
    const paybill = 'paybill' in c && typeof c.paybill === 'string' ? c.paybill : '';
    return [{ id: c.id, name: c.name, phones, paybill, hue: Number('hue' in c ? c.hue : 0) || 0, uses: Number('uses' in c ? c.uses : 0) || 0 }];
  });
  const ids = new Set(valid.map(c => c.id));
  return {
    contacts: valid,
    top: Array.isArray(top) ? [...new Set(top.filter((id): id is string => typeof id === 'string' && ids.has(id)))].slice(0, TOP_SIZE) : [],
    day: typeof day === 'string' ? day : ''
  };
}

/** Adds the contacts of a backup. A name that is already here keeps its own phones; those are returned. */
export function mergeBook(book: ContactBook, incoming: ContactBook): Contact[] {
  const different: Contact[] = [];
  for (const c of incoming.contacts) {
    const mine = sameName(book, c.name);
    if (!mine) {
      Object.assign(addContact(book, c.name, c.phones, c.paybill), { hue: c.hue, uses: c.uses });
      continue;
    }
    mine.paybill ||= c.paybill;
    if ([...mine.phones].sort().join() !== [...c.phones].sort().join()) different.push(c);
  }
  return different;
}
