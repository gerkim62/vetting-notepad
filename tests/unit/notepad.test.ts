import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RichNotepad, htmlForCopy, writeDualClipboard } from '../../src/lib/notepad.js';

describe('the text of a note', () => {
  const changed = vi.fn();
  let pad: RichNotepad, root: HTMLElement;
  const button = (format: string) => document.querySelector<HTMLElement>(`[data-format="${format}"]`)!;
  beforeEach(() => {
    changed.mockClear();
    Range.prototype.getBoundingClientRect ??= () => ({ top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 }) as DOMRect;
    document.body.innerHTML = '<div id="m"></div><div id="b"><button data-format="bold"></button><button data-format="bullet"></button><button data-format="ordered"></button></div>';
    pad = new RichNotepad({ mountElement: document.getElementById('m')!, buttons: document.getElementById('b')!, onChange: changed });
    root = document.querySelector('.ql-editor')!;
  });

  it('shows another note without calling it a change', async () => {
    const html = '<p>One  two</p><ol><li data-list="bullet"><span class="ql-ui" contenteditable="false"></span><strong>A</strong></li></ol>';
    pad.setContent(html, '');
    await new Promise(r => setTimeout(r, 20));
    expect(root.innerHTML).toBe(html);
    pad.setContent('', 'Plain\nold note');
    expect([...root.children].map(p => p.textContent)).toEqual(['Plain', 'old note']);
    expect(changed).not.toHaveBeenCalled();
  });

  it('pastes plain text, with its lines', () => {
    pad.setContent('<p>Hi </p>', '');
    pad.focus();
    const paste = Object.assign(new Event('paste', { bubbles: true, cancelable: true }), {
      clipboardData: { getData: (type: string) => (type === 'text/plain' ? '**A**\r\nB' : '<b>A</b><br>B') }
    });
    root.dispatchEvent(paste);
    expect(paste.defaultPrevented).toBe(true);
    expect(changed.mock.calls.at(-1)![0]).toEqual({ html: '<p>Hi **A**</p><p>B</p>', text: 'Hi **A**\nB' });
  });

  it('formats with the buttons, and presses only the active one', () => {
    pad.setContent('<p>Line</p>', '');
    pad.focus();
    button('bullet').click();
    expect(root.querySelector('li')!.dataset.list).toBe('bullet');
    expect([...document.querySelectorAll('button')].map(b => b.getAttribute('aria-pressed'))).toEqual(['false', 'true', 'false']);
    button('ordered').click();
    expect(root.querySelector('li')!.dataset.list).toBe('ordered');
    button('ordered').click();
    expect(root.innerHTML).toBe('<p>Line</p>');
  });
});

describe('copying a note', () => {
  it('turns the lists of the editor into real bullets and numbers', () => {
    const li = (kind: string, text: string) => `<li data-list="${kind}"><span class="ql-ui"></span>${text}</li>`;
    expect(htmlForCopy(`<p>Hi</p><ol>${li('bullet', 'a')}${li('bullet', 'b')}${li('ordered', '<b>c</b>')}</ol>`))
      .toBe('<p>Hi</p><ul><li>a</li><li>b</li></ul><ol><li><b>c</b></li></ol>');
  });

  it('writes both kinds, falls back to plain text, and says when neither worked', async () => {
    const written: Record<string, Blob>[] = [];
    let plain = '';
    vi.stubGlobal('ClipboardItem', class { constructor(items: Record<string, Blob>) { written.push(items); } });
    const clip = { write: vi.fn(async () => {}), writeText: vi.fn(async (t: string) => { plain = t; }) };
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: clip });
    expect(await writeDualClipboard('<p>A</p><p>B</p>', 'A\nB')).toBe(true);
    expect(Object.keys(written[0]!)).toEqual(['text/plain', 'text/html']);
    clip.write.mockRejectedValue(new Error('no'));
    expect([await writeDualClipboard('<p>A</p>', 'A\nB'), plain]).toEqual([true, 'A\nB']);
    clip.writeText.mockRejectedValue(new Error('no'));
    expect(await writeDualClipboard('<p>A</p>', 'A')).toBe(false);
    vi.unstubAllGlobals();
  });
});
