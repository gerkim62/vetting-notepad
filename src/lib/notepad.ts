/** The text of a note: Quill, with our own buttons, and copying as both HTML and plain text. */

import Quill from 'quill';
import 'quill/dist/quill.core.css';
import { logger } from './logger.js';

export type NoteFormat = 'bold' | 'italic' | 'underline' | 'bullet' | 'ordered';

export interface RichNotepadOptions {
  mountElement: HTMLElement;
  /** Buttons with `data-format`. The ones that apply where the cursor is are pressed. */
  buttons: HTMLElement;
  /** Only for changes by the agent, not for `setContent`. */
  onChange: (data: { html: string; text: string }) => void;
}

/** Quill keeps bullets in a numbered list with a mark of its own. Other programs need real ones. */
export function htmlForCopy(html: string): string {
  const body = new DOMParser().parseFromString(html, 'text/html').body;
  for (const mark of body.querySelectorAll('.ql-ui')) mark.remove();
  for (const list of body.querySelectorAll('ol')) {
    let part: Element | undefined;
    for (const item of [...list.children]) {
      const tag = item.getAttribute('data-list') === 'bullet' ? 'UL' : 'OL';
      if (!part || part.tagName !== tag) {
        part = document.createElement(tag);
        list.before(part);
      }
      item.removeAttribute('data-list');
      part.append(item);
    }
    list.remove();
  }
  return body.innerHTML;
}

export async function writeDualClipboard(html?: string | null, plainText?: string | null): Promise<boolean> {
  const plain = (plainText || '').trim();
  const rich = html || `<p>${plain}</p>`;

  if (typeof navigator !== 'undefined' && navigator.clipboard) {
    if (typeof ClipboardItem !== 'undefined' && navigator.clipboard.write) {
      try {
        const textBlob = new Blob([plain], { type: 'text/plain' });
        const htmlBlob = new Blob([rich], { type: 'text/html' });
        const item = new ClipboardItem({
          'text/plain': textBlob,
          'text/html': htmlBlob
        });
        await navigator.clipboard.write([item]);
        return true;
      } catch (err) {
        // Fallback to writeText if write([ClipboardItem]) is restricted
        logger.warn('notepad', 'ClipboardItem write failed, falling back to writeText', { err });
      }
    }

    if (navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(plain);
        return true;
      } catch (err) {
        logger.captureError('notepad', err, { action: 'writeDualClipboardFallback' });
        return false;
      }
    }
  }
  return false;
}

const isFormat = (x: string | undefined): x is NoteFormat => !!x && ['bold', 'italic', 'underline', 'bullet', 'ordered'].includes(x);

export class RichNotepad {
  private readonly quill: Quill;

  constructor(private readonly options: RichNotepadOptions) {
    const { mountElement, buttons, onChange } = options;
    this.quill = new Quill(mountElement, { placeholder: 'Write a note', modules: { toolbar: false } });
    // Before Quill's own listener, which would keep the formatting of what is pasted.
    mountElement.addEventListener('paste', e => this.pastePlain(e), true);
    // Keeps the selection in the text.
    buttons.addEventListener('mousedown', e => e.preventDefault());
    buttons.addEventListener('click', e => {
      const format = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-format]')?.dataset.format : undefined;
      if (isFormat(format)) this.toggle(format);
    });
    this.quill.on('editor-change', () => this.showFormats());
    this.quill.on('text-change', () => onChange({ html: this.quill.root.innerHTML, text: this.quill.getText().trim() }));
  }

  /** Shows another note. This is not a change, and Undo never reaches back to the note before it. */
  setContent(html: string, text: string): void {
    if (html) {
      this.quill.root.innerHTML = html;
      this.quill.update('silent');
    } else {
      this.quill.setText(text, 'silent');
    }
    this.quill.history.clear();
    this.quill.root.scrollTop = 0;
    this.showFormats();
  }

  /** Puts the cursor at the end. */
  focus(): void {
    this.quill.focus({ preventScroll: true });
    this.quill.setSelection(this.quill.getLength() - 1, 0);
  }

  private toggle(format: NoteFormat): void {
    this.quill.focus();
    const now = this.quill.getFormat();
    if (format === 'bullet' || format === 'ordered') this.quill.format('list', now.list === format ? false : format, 'user');
    else this.quill.format(format, !now[format], 'user');
    this.showFormats();
  }

  private showFormats(): void {
    const range = this.quill.getSelection();
    const now = range ? this.quill.getFormat(range) : {};
    for (const button of this.options.buttons.querySelectorAll<HTMLElement>('[data-format]')) {
      const { format } = button.dataset;
      button.setAttribute('aria-pressed', String(isFormat(format) && (now.list === format || now[format] === true)));
    }
  }

  private pastePlain(e: ClipboardEvent): void {
    e.preventDefault();
    e.stopPropagation();
    const text = (e.clipboardData?.getData('text/plain') ?? '').replace(/\r\n?/g, '\n');
    const range = this.quill.getSelection(true);
    if (!text || !range) return;
    if (range.length) this.quill.deleteText(range.index, range.length, 'user');
    this.quill.insertText(range.index, text, 'user');
    this.quill.setSelection(range.index + text.length, 0, 'user');
  }
}
