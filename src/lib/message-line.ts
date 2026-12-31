import { renderIcon } from './icons.js';

export type MessageTone = 'info' | 'success' | 'warn' | 'danger' | 'advice';

/** `tip` is for the notepad's own tooltip. */
export interface MessageAction { label: string; run: () => void; tip?: string }
export interface Message {
  text: string;
  /** Shown before the text, with a tick. The text then stays on one row, cut at the end if it is long. */
  title?: string;
  /** Another look than the tick, for a title that is not good news: 'you' waits for the agent, 'calm' only tells. */
  look?: 'you' | 'calm';
  tone?: MessageTone;
  actions?: MessageAction[];
  /** How long it shows. 0 keeps it until it is acted on, closed or cleared, which needs a `key`. */
  ms?: number;
  /** Names the message so it can be updated or cleared. */
  key?: string;
  /** Why a message that stays is there. Once closed, it only comes back for another reason. */
  reason?: string;
  /** Among messages that stay, this one gives way to the others. */
  behind?: boolean;
  /** The text is shown in full below its title, with the buttons under it. */
  long?: boolean;
}

/** The message for a copied note: its first line. Of a declined one only the reason, which is what there is room for. */
export function copiedMessage(note: string): Message {
  const first = note.split('\n').find(line => line.trim()) ?? '';
  return { title: 'Copied', text: first.replace(/^[^:]*: Declined, /, ''), ms: 2500 };
}

/**
 * The one place for messages, right above the buttons, one at a time.
 * A message that stays waits while a short one shows. All of them wait while a panel is open.
 */
export class MessageLine {
  private passing: Message | null = null;
  private staying: Message[] = [];
  /** The reasons of messages that were closed, by key. */
  private readonly closed = new Map<string, string>();
  private shown: Message | null = null;
  private held = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private endsAt = 0;
  private left = 0;

  /** `beside` is a button that may sit on top of the messages, so they leave room for it. */
  constructor(private readonly el: HTMLElement, private readonly beside?: () => DOMRect | undefined) {
    // Only a real move counts. A mouse that was already resting here does not stop the clock.
    el.addEventListener('pointermove', e => {
      if (!this.timer || (e.movementX === 0 && e.movementY === 0)) return;
      this.left = Math.max(0, this.endsAt - Date.now());
      this.stopClock();
      el.classList.add('paused');
    });
    el.addEventListener('pointerleave', () => {
      if (el.classList.contains('paused')) this.startClock();
    });
    // Again once the button has moved with the window.
    window.addEventListener('resize', () => { this.fit(); setTimeout(() => this.fit(), 200); });
  }

  show(message: Message): void {
    const ms = message.ms ?? 3500;
    if (ms > 0) {
      this.dropPassing();
      this.passing = message;
      this.left = ms;
    } else {
      const key = message.key ?? '';
      if (this.closed.has(key) && this.closed.get(key) === (message.reason ?? '')) return;
      this.closed.delete(key);
      const same = this.staying.findIndex(m => m.key === message.key);
      if (same >= 0) this.staying[same] = message;
      else if (message.behind) this.staying.unshift(message);
      else this.staying.push(message);
    }
    this.render();
  }

  /** What the message was about is over. */
  clear(key: string): void {
    if (this.passing?.key === key) this.dropPassing();
    this.staying = this.staying.filter(m => m.key !== key);
    this.closed.delete(key);
    this.render();
  }

  /** Closes the message on screen. */
  close(): void {
    const message = this.shown;
    if (!message) return;
    if (message === this.passing) {
      this.dropPassing();
    } else {
      this.closed.set(message.key ?? '', message.reason ?? '');
      this.staying = this.staying.filter(m => m !== message);
    }
    this.render();
  }

  /** Ends a short message, because its action no longer fits what happened since. */
  endPassing(): void {
    this.dropPassing();
    this.render();
  }

  isShowing(key: string): boolean { return this.shown?.key === key; }

  /** A panel opened or closed. Opening one removes a short message. What is said meanwhile shows once it has closed. */
  hold(on: boolean): void {
    this.held = on;
    if (on) this.dropPassing();
    this.render();
  }

  /** Leaves room for the button beside it, and tells the form how much of it is covered. */
  fit(): void {
    const { el } = this;
    el.style.paddingLeft = el.style.paddingRight = '';
    const button = this.shown ? this.beside?.() : undefined;
    if (button?.width) {
      const at = el.getBoundingClientRect();
      if (button.bottom > at.top - 4 && button.top < at.bottom) {
        const isLeft = button.left + button.width / 2 < at.left + at.width / 2;
        if (isLeft) el.style.paddingLeft = `${button.right - at.left + 8}px`;
        else el.style.paddingRight = `${at.right - button.left + 6}px`;
      }
    }
    el.parentElement?.style.setProperty('--message', `${this.shown ? el.offsetHeight : 0}px`);
  }

  private startClock(): void {
    this.stopClock();
    this.el.classList.remove('paused');
    this.endsAt = Date.now() + this.left;
    this.timer = setTimeout(() => { this.dropPassing(); this.render(); }, this.left);
  }

  private stopClock(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  private dropPassing(): void {
    this.stopClock();
    this.passing = null;
  }

  private act(label: string): void {
    const message = this.shown;
    const action = message?.actions?.find(a => a.label === label);
    // Removed first, so that a message shown by the action itself is kept.
    if (this.passing === message) this.dropPassing();
    this.staying = this.staying.filter(m => m !== message);
    this.render();
    action?.run();
  }

  private render(): void {
    const { el, shown: was } = this;
    const message = this.held ? null : this.passing ?? this.staying.at(-1) ?? null;
    if (message === was) return;
    this.shown = message;
    const text = el.querySelector('.msg-text');
    if (message && message !== this.passing && text && was?.key === message.key && was?.tone === message.tone && was?.long === message.long) {
      // A message that stays only changes its words, so that its buttons keep the focus.
      text.textContent = message.text;
      return this.fit();
    }
    el.classList.remove('paused');
    el.classList.toggle('on', message !== null);
    el.classList.toggle('titled', !!message?.title);
    el.classList.toggle('stays', message !== null && message !== this.passing);
    el.classList.toggle('long', !!message?.long);
    el.dataset.tone = message?.tone ?? 'info';
    el.dataset.look = message?.look ?? '';
    el.replaceChildren(...(message ? this.parts(message) : []));
    this.fit();
    if (message && message === this.passing) this.startClock();
  }

  private parts(message: Message): HTMLElement[] {
    const make = (tag: string, className: string, text = ''): HTMLElement =>
      Object.assign(document.createElement(tag), { className, textContent: text });
    const button = (className: string, label: string, run: () => void): HTMLElement => {
      const btn = make('button', className, label);
      btn.setAttribute('type', 'button');
      btn.addEventListener('click', run);
      return btn;
    };
    const body = make('div', 'msg-body');
    if (message.title) {
      const title = make('b', 'msg-title');
      if (!message.look) title.innerHTML = renderIcon('Check', { size: 13, strokeWidth: 3 });
      title.append(message.title);
      body.append(title);
    }
    const text = make('span', 'msg-text', message.text);
    if (message.title && !message.long) text.title = message.text;
    body.append(text);
    const close = button('msg-close', '', () => this.close());
    close.innerHTML = renderIcon('X', { size: 14, strokeWidth: 2.4 });
    close.title = 'Close';
    close.setAttribute('aria-label', 'Close');
    const parts = [body, ...(message.actions ?? []).map(a => {
      const btn = button('msg-act', a.label, () => this.act(a.label));
      if (a.tip) btn.dataset.tip = a.tip;
      return btn;
    }), close];
    if (message === this.passing) {
      const time = make('i', 'msg-time');
      time.style.animationDuration = `${this.left}ms`;
      parts.push(time);
    }
    return parts;
  }
}
