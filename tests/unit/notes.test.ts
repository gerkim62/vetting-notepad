import { describe, expect, it } from 'vitest';
import { editedLong, editedShort, findNotes, noteName, readNotes } from '../../src/lib/notes.js';

let n = 0;
const id = () => `n${++n}`;
const note = (title: string, text = '', updatedAt = 0) => ({ id: id(), title, text, html: '', updatedAt });

describe('notes', () => {
  it('keeps every saved name and all content, and only drops the placeholder', () => {
    const saved = [
      { id: 'a', title: 'Paybill callbacks', text: 'Call after 2 PM', html: '<p>Call after 2 PM</p>', updatedAt: 5 },
      { id: 'b', title: 'Untitled Note', text: 'First\nSecond', html: '<p>First</p><p>Second</p>', updatedAt: 6 },
      { title: 'First', text: 'First\nSecond', createdAt: 7 },
      null
    ];
    expect(readNotes(saved, () => 'new')).toEqual([
      saved[0],
      { ...saved[1], title: '' },
      { id: 'new', title: 'First', text: 'First\nSecond', html: '', updatedAt: 7 }
    ]);
    expect(readNotes(undefined, () => 'new')).toEqual([{ id: 'new', title: 'General Notes', text: '', html: '', updatedAt: 0 }]);
  });

  it('names a note after its first line until it is given a name', () => {
    expect([noteName(note('')), noteName(note('', ' \nHello\nMore')), noteName(note('Mine', 'Hello'))]).toEqual(['Untitled note', 'Hello', 'Mine']);
  });

  it('previews the first line that is not already the name', () => {
    const previews = [note('Mine', 'One\nTwo'), note('', 'One\nTwo'), note('', 'One'), note('Mine'), note('')];
    expect(findNotes(previews, '').map(f => f.preview)).toEqual(['One', 'Two', 'No more text', 'Empty', 'Empty']);
  });

  it('finds names first, then text inside with the line that matches', () => {
    const inside = note('Shift', 'Hello\nAsk about the swap steps');
    const named = note('Swap list', 'Nothing');
    expect(findNotes([inside, named, note('Other', 'x')], 'SWAP').map(f => [f.name, f.preview])).toEqual([['Swap list', 'Nothing'], ['Shift', 'Ask about the swap steps']]);
    expect(findNotes([inside, named], 'shift steps').map(f => f.name)).toEqual(['Shift']);
    expect(findNotes([inside, named], 'zzz')).toEqual([]);
  });

  it('says when a note was edited', () => {
    const now = new Date(2026, 11, 24, 18, 0);
    const at = (...d: [number, number, number, number, number]) => new Date(...d).getTime();
    const times = [0, at(2026, 11, 24, 16, 20), at(2026, 11, 23, 23, 50), at(2026, 11, 5, 9, 5), at(2025, 11, 5, 9, 5)];
    expect(times.map(t => editedLong(t, now).replace(/\s/g, ' '))).toEqual(['Not edited yet', 'Edited today, 4:20 PM', 'Edited yesterday, 11:50 PM', 'Edited 5 Dec', 'Edited 5 Dec 2025']);
    expect(times.slice(0, 4).map(t => editedShort(t, now).replace(/\s/g, ' '))).toEqual(['', '4:20 PM', 'Yesterday', '5 Dec']);
  });
});
