import type { NoteItem } from '../types/index.js';

/** Names the notepad used to give by itself. They now follow the first line instead. */
const PLACEHOLDER = /^untitled note$/i;

/** Reads the saved notes. Every name that was given is kept. */
export function readNotes(saved: unknown, newId: () => string): NoteItem[] {
  const list: unknown[] = Array.isArray(saved) ? saved : [];
  const notes = list.flatMap((raw): NoteItem[] => {
    if (typeof raw !== 'object' || raw === null) return [];
    const text = (key: string): string => {
      const value: unknown = Reflect.get(raw, key);
      return typeof value === 'string' ? value : '';
    };
    const time = [Reflect.get(raw, 'updatedAt'), Reflect.get(raw, 'createdAt')].find((t): t is number => typeof t === 'number');
    const title = text('title').trim();
    return [{ id: String(Reflect.get(raw, 'id') || newId()), title: PLACEHOLDER.test(title) ? '' : title, text: text('text'), html: text('html'), updatedAt: time ?? 0 }];
  });
  return notes.length ? notes : [{ id: newId(), title: 'General Notes', text: '', html: '', updatedAt: 0 }];
}

const linesOf = (note: NoteItem): string[] => note.text.split('\n').map(line => line.trim()).filter(Boolean);

/** A given name stays. Without one, the first line is the name. */
export const noteName = (note: NoteItem): string => note.title || automaticName(note);
export const automaticName = (note: NoteItem): string => linesOf(note)[0] || 'Untitled note';
export const isEmptyNote = (note: NoteItem): boolean => note.text.trim() === '';

const clock = (time: Date): string => time.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

function daysAgo(time: Date, now: Date): number {
  const day = (d: Date): number => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return Math.round((day(now) - day(time)) / 864e5);
}

/** "4:20 PM", "Yesterday" or "5 Dec" for the list. */
export function editedShort(at: number, now = new Date()): string {
  if (!at) return '';
  const time = new Date(at);
  const days = daysAgo(time, now);
  if (days < 1) return clock(time);
  return days < 2 ? 'Yesterday' : time.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

/** The line above the text: "Edited today, 4:20 PM". */
export function editedLong(at: number, now = new Date()): string {
  if (!at) return 'Not edited yet';
  const time = new Date(at);
  const days = daysAgo(time, now);
  if (days < 1) return `Edited today, ${clock(time)}`;
  if (days < 2) return `Edited yesterday, ${clock(time)}`;
  const year = time.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' as const };
  return `Edited ${time.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...year })}`;
}

export interface FoundNote { note: NoteItem; name: string; preview: string }

export const wordsOf = (query: string): string[] => query.trim().toLowerCase().split(/\s+/).filter(Boolean);

/** Notes that have every word, in the name or inside. Matching names come first, and the preview is the line that matches. */
export function findNotes(notes: NoteItem[], query: string): FoundNote[] {
  const words = wordsOf(query);
  const has = (text: string, word: string): boolean => text.toLowerCase().includes(word);
  const found = notes.flatMap(note => {
    const name = noteName(note);
    const lines = linesOf(note);
    if (!words.every(word => has(name, word) || lines.some(line => has(line, word)))) return [];
    const byName = words.every(word => has(name, word));
    const match = byName ? undefined : lines.find(line => words.some(word => has(line, word)));
    return [{ note, name, byName, preview: match ?? lines[note.title ? 0 : 1] ?? (lines.length ? 'No more text' : 'Empty') }];
  });
  return [...found.filter(f => f.byName), ...found.filter(f => !f.byName)];
}
