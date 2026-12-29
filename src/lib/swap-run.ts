/**
 * Does a SIM swap in View 360 from the notes: decides the next click from what the pop-up shows, and what the notepad
 * says about it. It clicks nothing itself and knows nothing about the page or the form, so both are passed in.
 */
import {
  V360_SWAP_DO, answerText, commentWords,
  type AnswerTab, type CheckKey, type SwapAction, type SwapCheck, type SwapCommand, type SwapPage, type SwapReply, type SwapStep
} from './swap-page.js';

export interface SwapNotes {
  /** Nine digits, or '' while unfinished. */
  caller: string;
  line: string;
  serial: string;
  /** What still has to be done before the details are complete, or ''. */
  todo: string;
  /** The whole note, for the comments. */
  note: string;
  /** What the customer answered, by the `v360` key of the field. */
  answers: Record<string, { text: string; passed: boolean }>;
  /** The reason to decline that is picked, or ''. */
  declined: string;
}
/** Which reasons to decline go with a check that did not pass. More than one: the agent says which. */
export interface SwapRules {
  caller: Partial<Record<CheckKey, SwapReason[]>>;
  line: Partial<Record<CheckKey, SwapReason[]>>;
  /** Checks of the line that can be put right first. Their reason is offered, and never picked by itself. */
  fixable?: Partial<Record<CheckKey, Fixable>>;
}
export interface Fixable { title: string; tip: string }
export interface SwapReason { id: string; name: string; notForAgents: boolean }

export interface Chip { kind: 'ok' | 'load' | 'warn' | 'bad'; tip: string; word: string }
export interface Say {
  title: string;
  text: string;
  /** 'you' waits for the agent, 'calm' only tells. */
  look: 'you' | 'calm';
  tone?: 'warn' | 'advice';
  /** Goes away on its own. */
  ms?: number;
  /** The text is the Key Comment of this number. It has a card of its own, with its own buttons. */
  comment?: { side: 'caller' | 'line'; number: string };
  /** A reason to pick, or nothing for carrying on. */
  actions?: { label: string; reason?: SwapReason }[];
}
export interface SwapView {
  /** `done` stands before a button that has something else to do by now. */
  button: { label: string; look: '' | 'go' | 'stop' | 'done'; done?: string };
  /** 'caller', 'line' or the `v360` key of an answer. */
  chips: Record<string, Chip>;
  say: Say | null;
  /** Key Comments that it does not ask about. They show until the swap is sent. */
  silenced: { side: 'caller' | 'line'; text: string }[];
  /** Counts clicks on the button, so that a message that was closed comes back. */
  asked: number;
}
/** What My stats counts of a swap, with the screen it happened on. `clicks` is one for each thing it did in View 360. */
export type SwapEvent = 'started' | 'waited' | 'comment' | 'stopped' | 'left' | 'failed' | 'sent' | 'sentAuto' | 'byHand' | 'swapped' | 'refused' | 'unsure' | 'home' | 'home360' | 'clicks';
export interface SwapHost {
  /** null when the open type is not a swap. */
  notes(): SwapNotes | null;
  rules(): SwapRules;
  /** null when the page did not answer. */
  send(tab: number, command: SwapCommand): Promise<SwapReply | null>;
  show(view: SwapView | null): void;
  /** Puts an answer in the notes that the agent ticked in View 360. */
  fill(key: string, text: string): void;
  /** View 360 says that it is swapped, and `note` is in its comments. */
  swapped(note: string): void;
  decline(reason: string): void;
  undecline(reason: string): void;
  sendsByItself(): boolean;
  /** Whether the agent does not want to be asked about a Key Comment with these words. */
  isRoutine(comment: string): boolean;
  markRoutine(comment: string): void;
  count(what: SwapEvent, step: SwapStep): void;
}

export const SERIAL_LENGTH = 20;
/** A double click on Swap must not stop it, and one on Stop must not send. */
export const STOP_AFTER_MS = 500;
export const SEND_AFTER_MS = 1000;
/** Nor may a click that was meant for the button before go Home. */
export const HOME_AFTER_MS = 600;
/** Longer than anything that was recorded: checks took up to 5 s and the final status up to 12 s. */
/** The checks were seen to take 30 seconds. */
export const STEP_LIMIT_MS = 45_000;
export const STATUS_LIMIT_MS = 60_000;
/** A pop-up may be replaced by the next one. */
export const CLOSED_AFTER_MS = 1200;
/** Results and ticks stay this long before it goes on, so that the agent sees them. */
export const SEE_MS = 400;
/** A swap that goes by itself waits this long on the filled form, so that there is time to stop it. */
export const HOLD_MS = 1500;
/** How long another window may stay after a click before the agent has to look. One that says it is busy gets as long as any screen. */
export const BETWEEN_MS = 3000;
/** The window about a whitelisted number may be left from an earlier customer, until the first screen replaces it. */
export const LEFTOVER_MS = 1000;

const ORDER: SwapStep[] = ['none', 'calling', 'callerChecks', 'lineChecks', 'answers', 'form', 'received', 'result'];
const AIRTIME = 'airtimeBalance';
const MPESA = ['mpesaBalance', 'fulizaLimit', 'mshwariLimit', 'kcbLimit', 'mpesaRegDate'];

/** The word on the chip, and the whole of it for the tooltip. */
const WORDS: Record<'caller' | 'line', Partial<Record<CheckKey, [string, string]>>> = {
  caller: {
    active: ['Inactive', 'Line Is Active not passed'],
    recent: ['<72h', 'swapped in the last 72 hours'],
    limit: ['2 swaps', 'already asked for 2 swaps in 24 hours'],
    tenure: ['<30d', 'less than 30 days on the network'],
    fraud: ['Fraud', 'in a fraud location'],
    alert: ['High Alert', 'on High Alert']
  },
  line: {
    active: ['Inactive', 'Line Is Active not passed'],
    tenure: ['<24h', 'less than 24 hours on the network'],
    fraud: ['Fraud', 'in a fraud location'],
    alert: ['High Alert', 'on High Alert'],
    golden: ['Golden', 'a golden number'],
    whitelist: ['Whitelist', 'self whitelisted'],
    roaming: ['Roaming', 'roaming'],
    regulated: ['Regulated', 'the account is regulated'],
    prepaid: ['Postpay', 'not prepaid'],
    iprs: ['IPRS', 'not verified on IPRS']
  }
};
const WHITELISTED = /\bwhitelist/i;
/** Says no more than what the agent already carried on with. */
const ONLY_BARRED = /^SIM SWAP\b[^.]{0,40}-\s*Subscriber barred\.?$/i;
const yours = (text: string): Say => ({ title: 'Your turn', text, look: 'you' });
const calm = (title: string, text: string): Say => ({ title, text, look: 'calm' });
const REDO = yours('number changed, redo');
const DECLINED = yours('a decline reason is picked');
const LOOK_THERE = yours('check View 360');
/** A technical error instead of the results of the checks. */
const FAILED: Say = { title: '360 failed', text: 'close it, then Swap', look: 'you', tone: 'warn' };

interface Stuck { side: 'caller' | 'line'; check: SwapCheck | null; reasons: SwapReason[]; picked: string; byHand: boolean; fix?: Fixable }
interface Sent {
  line: string; serial: string; ours: boolean;
  state: 'sending' | 'received' | 'checking' | 'swapped' | 'not' | 'unsure';
  says: string;
  /** The note that was put in View 360's comments, or ''. */
  note: string;
  /** When it ended. */
  at: number;
}

export class SwapRun {
  private readonly pages = new Map<number, SwapPage>();
  private tab = -1;
  private step: SwapStep = 'none';
  /** Swap was clicked and it clicks on. */
  private going = false;
  private startedAt = 0;
  private auto = false;
  private firstSerial = '';
  /** The screen on which the click to the next one was made. */
  private acted: SwapStep | null = null;
  /** What View 360 shows on the way to the next screen, and since when. */
  private between: { what: string; since: number } | null = null;
  /** What is being shown for a moment, and since when. */
  private seen: { what: string; since: number } | null = null;
  /** Set while the form is about to be sent by itself. */
  private soon: ReturnType<typeof setTimeout> | undefined;
  private limit: ReturnType<typeof setTimeout> | undefined;
  private closing: ReturnType<typeof setTimeout> | undefined;
  /** One thing at a time is asked of the page. */
  private asking = false;
  /** What it waits for on the screen with the answers. */
  private turn: Say | null = null;
  private notice: Say | null = null;
  private readonly tried = new Set<string>();
  private readonly ticked = new Map<string, boolean>();
  private readonly filledIn = new Set<string>();
  /** The form in View 360 was filled in, and since when. */
  private filled = false;
  private filledAt = 0;
  private put = { serial: '', note: '' };
  /** The result of the checks, with the numbers that were checked. */
  private checkedNumbers = { caller: '', line: '' };
  private results: Partial<Record<'caller' | 'line', Chip>> = {};
  private judged = new Set<SwapStep>();
  private highAlert = false;
  /** Key Comments of these checks that the agent carried on with, by their words. */
  private readonly readComments = new Set<string>();
  /** The Key Comment of each number, asked about or not. */
  private comments: Partial<Record<'caller' | 'line', string>> = {};
  private readonly silenced = new Set<'caller' | 'line'>();
  private stuck: Stuck | null = null;
  /** The barred line that the agent carries on with. */
  private carriedOn = '';
  private sent: Sent | null = null;
  private asked = 0;
  private wantsWhy = false;
  private cannotLeave = false;
  private updating = false;
  private again = false;

  constructor(private readonly host: SwapHost) {}

  /** The page tells what it shows. */
  report(tab: number, page: SwapPage): void {
    this.pages.set(tab, page);
    this.update();
  }

  closed(tab: number): void {
    if (!this.pages.delete(tab)) return;
    this.update();
  }

  /** Something changed in the notes or on the page. Safe to call often, and from within what it calls itself. */
  update(): void {
    this.again = true;
    if (this.updating) return;
    this.updating = true;
    try {
      // Each round settles something, so it ends. The limit is only there so that a mistake cannot hang the notepad.
      for (let i = 0; this.again && i < 20; i++) {
        this.again = false;
        this.settle();
      }
    } finally {
      this.updating = false;
    }
  }

  /** The Swap button. */
  press(now = Date.now()): void {
    const notes = this.host.notes();
    if (!notes) return;
    this.asked++;
    if (this.soon) {
      this.holdForm();
      this.filledAt = now;
      this.host.count('stopped', this.step);
    } else if (this.going) {
      if (now - this.startedAt > STOP_AFTER_MS) this.halt({ ...calm('Stopped', 'nothing was sent'), ms: 5000 }, 'stopped');
    } else if (this.leave) {
      if (now - (this.sent?.at ?? 0) > HOME_AFTER_MS) this.leave();
    } else if (this.sent) this.wantsWhy = this.isOver(this.sent) || !this.sent.ours;
    else if (this.filled) {
      if (now - this.filledAt > SEND_AFTER_MS && !this.formProblem(notes)) void this.sendForm(notes);
    } else if (this.why(notes)) {
      // What is missing now matters more than how the last one ended.
      this.notice = null;
      this.wantsWhy = true;
    } else {
      // The window was only just closed. That it is gone must not stop what starts now.
      if (this.closing) this.leaveScreen('none');
      this.going = true;
      this.host.count('started', this.step);
      this.startedAt = now;
      this.auto = this.host.sendsByItself();
      this.firstSerial = notes.serial;
      this.acted = null;
      this.notice = this.turn = this.seen = null;
      this.wantsWhy = false;
      this.tried.clear();
    }
    this.update();
  }

  /** "Carry on" for a barred line, or "Continue swap" for a Key Comment. With "Don’t ask again", the comment is remembered. */
  carryOn(isRoutine = false): void {
    const { page } = this;
    if (this.going && page?.comment) {
      this.readComments.add(commentWords(page.comment));
      if (isRoutine) this.host.markRoutine(page.comment);
      return this.update();
    }
    this.carriedOn = this.host.notes()?.line ?? '';
    this.update();
  }

  /** "Decline" on the card of a Key Comment. Nothing more is clicked while the agent looks for the reason. */
  declineComment(): void {
    if (this.going) this.halt(null, 'stopped');
    this.update();
  }

  /** Takes View 360 to its Home. null unless it still shows a customer whose swap is done. */
  get leave(): (() => void) | null {
    const { sent, tab, page } = this;
    if (sent?.state !== 'swapped' || page?.line !== sent.line || (page.step !== 'none' && page.step !== 'result')) return null;
    return () => {
      this.host.count('home', page.step);
      // No answer means that the page was loaded anew, which is fine as well.
      void this.host.send(tab, { type: V360_SWAP_DO, line: sent.line, step: page.step, do: 'home' }).catch(() => null).then(reply => {
        if (reply) this.pages.set(tab, reply.page);
        this.cannotLeave = reply?.ok === false;
        this.update();
      });
    };
  }

  private get page(): SwapPage | null { return this.pages.get(this.tab) ?? null; }

  /** Follows the tab with this line. While something is under way there, it stays with that tab. */
  private follow(notes: SwapNotes): void {
    const held = this.page;
    // It went away in the middle of something, which is dealt with first.
    if (!held && this.tab >= 0 && (this.going || this.filled || (this.sent && !this.isOver(this.sent)))) return;
    if (held && (this.going || this.filled || (this.sent && held.step !== 'none' && held.line === this.sent.line))) return;
    const same = [...this.pages].filter(([, p]) => notes.line !== '' && p.line === notes.line);
    const next = (same.find(([, p]) => p.step !== 'none') ?? same.find(([tab]) => tab === this.tab) ?? same.at(-1))?.[0] ?? -1;
    // The notes were cleared, and View 360 still has the last customer open.
    if (next === this.tab || (next < 0 && this.leave)) return;
    this.tab = next;
    this.leaveScreen('none');
  }

  private settle(): void {
    const notes = this.host.notes();
    if (!notes) {
      this.going = false;
      return this.host.show(null);
    }
    this.follow(notes);
    const { page } = this;
    if (page && this.isOnTheWay(page)) return this.host.show(this.view(notes));
    if (page) this.noticeStep(page, notes);
    else if (this.going || this.filled || this.isOpen) {
      // The tab was closed or left View 360.
      if (this.going) {
        this.notice = LOOK_THERE;
        this.host.count('left', this.step);
      }
      this.leaveScreen('none');
      if (this.sent && !this.isOver(this.sent)) this.end(this.sent, 'unsure');
    }
    this.forget(notes);
    if (page) {
      this.judge(page, notes);
      this.noticeAnswers(page, notes);
      if (this.sent) this.followSent(page);
      else if (this.filled) this.followForm(page, notes);
      else if (this.going) this.goOn(page, notes);
    }
    this.host.show(this.view(notes));
  }

  /** Whether this only shows until the screen that the last click leads to. Nothing in it is read or clicked. */
  private isOnTheWay({ step, busy, says }: SwapPage): boolean {
    // The first look right after the click on the tile still shows the last screen of an earlier swap.
    const isLeftover = this.step === 'none' && step !== 'none' && step !== 'other' && step !== 'calling';
    const isWhitelist = isLeftover && step === 'result' && WHITELISTED.test(says);
    if (!isWhitelist && (!this.going || this.acted !== this.step || !(step === 'other' || isLeftover))) {
      this.between = null;
      return false;
    }
    const limit = busy ? STEP_LIMIT_MS : isWhitelist ? LEFTOVER_MS : BETWEEN_MS;
    const what = busy ? 'busy' : isWhitelist ? 'whitelist' : step;
    if (this.between?.what !== what) {
      this.between = { what, since: Date.now() };
      setTimeout(() => { this.update(); }, limit);
      clearTimeout(this.closing);
      this.closing = undefined;
    }
    return Date.now() - this.between.since < limit;
  }

  private get isOpen(): boolean { return this.step !== 'none'; }
  private isAbout(sent: Sent, notes: SwapNotes): boolean { return notes.line === sent.line && notes.serial === sent.serial; }
  private isOver(sent: Sent): boolean { return sent.state === 'swapped' || sent.state === 'not' || sent.state === 'unsure'; }

  private holdForm(): void {
    clearTimeout(this.soon);
    this.soon = undefined;
  }

  private leaveScreen(step: SwapStep): void {
    this.holdForm();
    clearTimeout(this.limit);
    clearTimeout(this.closing);
    this.closing = undefined;
    this.step = step;
    this.acted = null;
    this.turn = null;
    if (!this.sent) this.wantsWhy = false;
    if (step !== 'form') this.filled = false;
    if (step === 'none') {
      // The line may be put right now, and tried again.
      if (this.stuck?.fix && !this.host.notes()?.declined) this.stuck = null;
      this.going = false;
      this.judged.clear();
      this.ticked.clear();
      this.filledIn.clear();
    }
  }

  private noticeStep(page: SwapPage, notes: SwapNotes): void {
    const { step } = page, was = this.step, wasFilled = this.filled;
    if (step !== 'none' && this.closing) {
      clearTimeout(this.closing);
      this.closing = undefined;
    }
    if (step === was) return;
    if (step === 'none') {
      // Only once it stays away: the next pop-up may be on its way.
      this.closing ??= setTimeout(() => {
        this.closing = undefined;
        if (this.page?.step !== 'none') return;
        const wasGoing = this.going || this.filled;
        this.leaveScreen('none');
        if (was === 'result') this.notice = null;
        if (this.sent) this.closedAfterSending(this.sent);
        else if (wasGoing) {
          this.notice = { ...calm('Stopped', 'nothing was sent'), ms: 5000 };
          this.host.count('stopped', was);
        }
        this.update();
      }, CLOSED_AFTER_MS);
      return;
    }
    const isBack = ORDER.indexOf(step) < ORDER.indexOf(was);
    this.leaveScreen(step);
    this.notice = null;
    if (step === 'other') {
      if (this.going) this.halt(LOOK_THERE);
      else if (this.sent && !this.isOver(this.sent)) this.startLimit(STATUS_LIMIT_MS);
      return;
    }
    if (step === 'result' && !this.sent && WHITELISTED.test(page.says)) return this.whitelisted(page, was, notes);
    if (step === 'result' && !this.sent && !page.swapped && ORDER.indexOf(was) > 0 && ORDER.indexOf(was) < ORDER.indexOf('form')) {
      if (this.going) this.halt(FAILED);
      else this.notice = FAILED;
      return;
    }
    if (step === 'form' && this.sent?.ours && this.sent.state === 'not') {
      // "Retry Upload" leads back to the form, and sending it again takes another click.
      this.sent = null;
      this.filled = true;
      this.filledAt = Date.now();
      this.put = { serial: '', note: '' };
    }
    // The agent went back, so they have the wheel.
    if (isBack && this.going) this.halt({ ...calm('Stopped', 'nothing was sent'), ms: 5000 }, 'stopped');
    if (step === 'calling') this.newChecks(notes);
    if (step === 'callerChecks') this.judged.delete(step);
    if (step === 'lineChecks') this.judged.delete(step);
    if (step === 'answers') { this.ticked.clear(); this.filledIn.clear(); }
    if (this.stuck && !this.stuck.byHand && ORDER.indexOf(step) > ORDER.indexOf(this.stuck.side === 'caller' ? 'callerChecks' : 'lineChecks')) {
      // They carry on by hand, so the note must not say that it was declined.
      this.stuck.byHand = true;
      this.takeBackReason(notes);
    }
    if ((step === 'received' || step === 'result') && !this.sent) {
      this.sent = { line: page.line, serial: notes.serial, ours: false, state: 'received', says: '', note: wasFilled ? this.put.note : '', at: 0 };
      this.host.count('byHand', step);
    }
  }

  /** View 360 refuses a whitelisted number: the line as soon as the pop-up opens, or another one later on. */
  private whitelisted(page: SwapPage, was: SwapStep, notes: SwapNotes): void {
    if (this.going) this.host.count('failed', 'result');
    this.going = false;
    const reasons = (was === 'none' && this.host.rules().line.whitelist) || [];
    if (!reasons.length) {
      this.notice = { title: 'View 360', text: page.says, look: 'you', tone: 'warn' };
      return;
    }
    this.checkedNumbers = { caller: '', line: page.line };
    this.comments = {};
    this.results = { line: { kind: 'bad', tip: 'View 360: in the SIM Swap whitelist', word: 'Whitelist' } };
    this.stuck = { side: 'line', check: null, reasons, picked: '', byHand: false };
    this.pickOnly(this.stuck, notes);
  }

  /** Picks the reason when there is only one that it can be. */
  private pickOnly(stuck: Stuck, notes: SwapNotes): void {
    const only = stuck.reasons.length === 1 && !stuck.fix ? stuck.reasons[0] : undefined;
    if (!only || notes.declined || notes[stuck.side] !== this.checkedNumbers[stuck.side]) return;
    stuck.picked = only.id;
    this.host.decline(only.id);
    this.again = true;
  }

  /** The checks start over, so what they said before is gone. */
  private newChecks(notes: SwapNotes): void {
    this.takeBackReason(notes);
    this.stuck = null;
    this.results = {};
    this.judged.clear();
    this.readComments.clear();
    this.comments = {};
    this.silenced.clear();
    this.highAlert = false;
    if (this.sent && this.sent.state !== 'swapped') this.sent = null;
  }

  private takeBackReason(notes: SwapNotes): void {
    if (this.stuck?.reasons.some(r => r.id === notes.declined)) {
      this.host.undecline(notes.declined);
      this.again = true;
    }
  }

  /** How a swap that was sent ended. Only the ones it sent itself are counted. */
  private end(sent: Sent, state: 'swapped' | 'not' | 'unsure'): void {
    if (sent.state === state) return;
    sent.state = state;
    sent.at = Date.now();
    this.cannotLeave = false;
    if (state === 'swapped' && sent.note) this.host.swapped(sent.note);
    if (sent.ours) this.host.count(state === 'not' ? 'refused' : state, this.step);
  }

  private closedAfterSending(sent: Sent): void {
    if (sent.state === 'checking') {
      this.host.count('unsure', 'received');
      Object.assign(sent, { state: 'received', ours: false });
    } else if (sent.state === 'sending') this.end(sent, 'unsure');
    // Once the agent has seen it, a swap that did not go through may be tried again.
    else if (sent.state === 'not' || sent.state === 'unsure') this.sent = null;
  }

  /** Drops what was about another customer. */
  private forget(notes: SwapNotes): void {
    const { sent, isOpen, checkedNumbers: was } = this;
    // Home is still wanted after the notes were cleared for the next caller. Another SIM for the same line is another swap.
    if (sent && !isOpen && !this.isAbout(sent, notes) && (!this.leave || (notes.line === sent.line && notes.serial !== ''))) this.sent = null;
    const isSame = (!this.results.caller || notes.caller === was.caller) && notes.line === was.line;
    if (!isOpen && !isSame && (this.results.caller || this.results.line)) {
      this.takeBackReason(notes);
      this.results = {};
      this.stuck = null;
      this.highAlert = false;
    } else if (this.stuck && !this.stuck.byHand && (this.stuck.side === 'caller' ? notes.caller !== was.caller : notes.line !== was.line)) {
      this.takeBackReason(notes);
      this.stuck = null;
    }
    if (this.carriedOn && notes.line !== this.carriedOn) this.carriedOn = '';
  }

  private judge(page: SwapPage, notes: SwapNotes): void {
    const side = page.step === 'callerChecks' ? 'caller' : page.step === 'lineChecks' ? 'line' : null;
    if (!side || !page.checked) return;
    this.comments[side] = page.barred && ONLY_BARRED.test(page.comment) ? '' : page.comment;
    if (this.judged.has(page.step)) return;
    this.judged.add(page.step);
    clearTimeout(this.limit);
    this.checkedNumbers = { caller: page.caller, line: page.line };
    const bad = page.checks.filter(c => !c.ok);
    const count = `${page.checks.length - bad.length} of ${page.checks.length}`;
    const allPassed = `all ${page.checks.length} checks passed`;
    // SAKA: the calling number on High Alert does not stop a swap.
    if (side === 'caller' && bad.length > 0 && bad.every(c => c.key === 'alert')) {
      this.highAlert = true;
      this.results.caller = { kind: 'warn', tip: 'View 360: calling number is on High Alert. SAKA says carry on', word: 'High Alert' };
      return;
    }
    if (side === 'line' && page.barred && (page.allOk || (bad.length > 0 && bad.every(c => c.key === 'active')))) {
      this.results.line = { kind: 'warn', tip: `View 360: ${bad.length ? `${count} checks passed` : allPassed}, Call Barring`, word: 'Barred' };
      return;
    }
    if (page.allOk) {
      this.results[side] = this.passedChip(page);
      return;
    }
    const { fixable, ...sides } = this.host.rules();
    const rules = sides[side];
    const fixOf = (c: SwapCheck | null): Fixable | undefined => (side === 'line' && c?.key ? fixable?.[c.key] : undefined);
    const reasonsOf = (c: SwapCheck): SwapReason[] => (c.key && rules[c.key]) || [];
    // A reason that also holds for agent lines comes first, then one that is certain.
    const rank = (c: SwapCheck): number => {
      const reasons = reasonsOf(c);
      return reasons.length === 0 ? 3 : reasons.length > 1 || fixOf(c) ? 2 : reasons[0]?.notForAgents ? 1 : 0;
    };
    const check = [...bad].sort((a, b) => rank(a) - rank(b))[0] ?? null;
    const [word, words] = (check?.key && WORDS[side][check.key]) || ['Failed', check ? `${check.name} not passed` : 'not all checks passed'];
    const reasons = check ? reasonsOf(check) : [];
    const fix = fixOf(check);
    this.results[side] = { kind: 'bad', tip: fix?.tip ?? `View 360: ${words}${reasons.length > 1 ? this.exempt(reasons) : ''}`, word };
    this.stuck = { side, check, reasons, picked: '', byHand: false, fix };
    if (this.going) this.host.count('failed', page.step);
    this.going = false;
    this.pickOnly(this.stuck, notes);
  }

  private passedChip(page: SwapPage): Chip { return { kind: 'ok', tip: `View 360: all ${page.checks.length} checks passed`, word: '' }; }

  /** Whether it waits for the agent to read the Key Comment. Going on in View 360 by hand will do as well. */
  private asksAboutComment(page: SwapPage, side: 'caller' | 'line'): boolean {
    const comment = this.comments[side] ?? '', isRead = this.readComments.has(commentWords(comment));
    this.silenced.delete(side);
    if (!comment || isRead || this.host.isRoutine(comment)) {
      this.turn = null;
      if (comment && !isRead) this.silenced.add(side);
      return false;
    }
    if (this.turn) return true;
    this.host.count('comment', this.step);
    this.turn = { title: 'Key Comment', text: comment, look: 'you', tone: 'warn', comment: { side, number: page[side] } };
    return true;
  }

  private exempt(reasons: SwapReason[]): string {
    const names = reasons.filter(r => r.notForAgents).map(r => r.name);
    return names.length ? `\n${names.join(', ')} doesn’t apply to agent lines` : '';
  }

  private noticeAnswers(page: SwapPage, notes: SwapNotes): void {
    if (page.step !== 'answers') return;
    for (const { key, ticked, value } of page.answers) {
      this.ticked.set(key, ticked);
      if (!ticked || !this.going || this.filledIn.has(key)) continue;
      this.filledIn.add(key);
      const text = notes.answers[key]?.text === '' ? answerText(key, value) : '';
      if (!text) continue;
      this.host.fill(key, text);
      this.again = true;
    }
  }

  private halt(notice: Say | null, how: 'stopped' | 'left' = 'left'): void {
    this.host.count(how, this.step);
    this.going = false;
    this.turn = null;
    clearTimeout(this.limit);
    this.notice = notice;
  }

  /** Why Swap cannot start, or null. The serial number is only needed on the form, so it may be typed while View 360 is checking. */
  private why(notes: SwapNotes): Say | null {
    const { page } = this;
    if (this.stuck) {
      return this.stuck.byHand ? calm('Stopped', 'carry on in View 360') : this.stuckSay(this.stuck, notes) ?? calm('Stopped', 'declined');
    }
    if (page?.barred && page.line === notes.line && this.carriedOn !== notes.line) return this.barredSay();
    if (notes.todo) return yours(notes.todo);
    if (notes.declined) return DECLINED;
    if (!page || page.line !== notes.line) return yours('line isn’t the one in 360');
    if (page.step === 'other' || page.step === 'result') return yours('close the window in 360');
    return null;
  }

  private isWhole(serial: string): boolean { return serial.length === SERIAL_LENGTH && /^\d+$/.test(serial); }
  private serialSay(serial: string): Say {
    if (!serial) return yours('type the SIMEX serial');
    return yours(serial.length === SERIAL_LENGTH ? 'SIMEX has letters in it' : `SIMEX has ${serial.length} of ${SERIAL_LENGTH} digits`);
  }
  private barredSay(): Say {
    return { title: 'CBS', text: 'check why barred', look: 'you', tone: 'warn', actions: [{ label: 'Carry on' }] };
  }

  private stuckSay(stuck: Stuck, notes: SwapNotes): Say | null {
    const { reasons, fix } = stuck, first = reasons[0];
    if (reasons.length > 1 || fix) {
      if (reasons.some(r => r.id === notes.declined)) return null;
      return { title: fix?.title ?? 'Which one?', text: '', look: 'you', tone: 'warn', actions: reasons.map(r => ({ label: r.name, reason: r })) };
    }
    if (first) return { ...calm('Decline', first.notForAgents ? 'unless agent line' : 'then click Copy'), tone: 'advice' };
    return { ...calm('Stopped', stuck.check ? `${stuck.check.name} not passed` : 'not all checks passed'), tone: 'warn' };
  }

  private numbersMatch(page: SwapPage, notes: SwapNotes): boolean {
    return page.caller !== '' && page.caller === notes.caller && page.line === notes.line;
  }

  /** The next click, if there is one to make on this screen. */
  private goOn(page: SwapPage, notes: SwapNotes): void {
    if (this.asking || this.acted === page.step || this.closing) return;
    const { step } = page;
    if (step !== 'none' && step !== 'calling' && !this.numbersMatch(page, notes)) return this.halt(REDO);
    if (page.line !== notes.line) return this.halt(REDO);
    if (notes.declined) return this.halt(DECLINED);
    if (step === 'none') return this.click(page, { do: 'open' });
    if (step === 'calling') return this.click(page, { do: 'proceed', caller: notes.caller });
    if (step === 'callerChecks' || step === 'lineChecks') {
      if (!this.judged.has(step)) this.startLimit();
      else if (this.asksAboutComment(page, step === 'callerChecks' ? 'caller' : 'line')) return;
      else if (this.wasSeen(step)) this.click(page, { do: 'proceed' });
      return;
    }
    if (step === 'answers') return this.answer(page, notes);
    if (step === 'form') return void this.fillForm(page, notes, true);
  }

  /** Whether this has been on screen for a moment. If not, it looks again once it has. */
  private wasSeen(what: string): boolean {
    if (this.seen?.what !== what) {
      this.seen = { what, since: Date.now() };
      setTimeout(() => { this.update(); }, SEE_MS);
    }
    return Date.now() - this.seen.since >= SEE_MS;
  }

  private startLimit(ms = STEP_LIMIT_MS): void {
    clearTimeout(this.limit);
    this.limit = setTimeout(() => {
      if (this.sent) {
        if (!this.isOver(this.sent)) this.end(this.sent, 'unsure');
      } else if (this.going) this.halt(LOOK_THERE);
      this.update();
    }, ms);
  }

  /** Asks the page to do one thing. What the page shows afterwards comes with the answer. */
  private async ask(page: SwapPage, action: SwapAction): Promise<boolean | null> {
    const { tab } = this;
    this.asking = true;
    const reply = await this.host.send(tab, { type: V360_SWAP_DO, line: page.line, step: page.step, ...action }).catch(() => null);
    this.asking = false;
    if (reply) this.pages.set(tab, reply.page);
    // The form is filled in again as the notes change, which saves no clicks.
    if (reply?.ok && !(action.do === 'fill' && this.filled)) this.host.count('clicks', page.step);
    return reply ? reply.ok : null;
  }

  /** A click that leads to the next screen. It is made once for each screen. */
  private click(page: SwapPage, action: SwapAction): void {
    this.acted = page.step;
    this.startLimit();
    void this.ask(page, action).then(ok => {
      // Not done, and nothing else moved on in the meantime: better to leave it to the agent.
      if (!ok && this.going && this.acted === page.step && (this.page?.step ?? 'none') === page.step) this.halt(LOOK_THERE);
      this.update();
    });
  }

  /** Ticks what the customer passed. What it cannot tick is left to the agent, and it goes on once they did. */
  private answer(page: SwapPage, notes: SwapNotes): void {
    if (!this.wasSeen(`answers ${[...this.ticked.values()].filter(Boolean).length}`)) return;
    if (page.ready) {
      this.turn = null;
      return this.click(page, { do: 'proceed' });
    }
    const canTick = (key: string) => notes.answers[key]?.passed === true && !this.tried.has(key) && !this.ticked.get(key);
    if (!this.ticked.get(AIRTIME)) {
      if (canTick(AIRTIME)) return this.tick(page, 'gsm', AIRTIME, notes);
      return this.waitFor(page, 'gsm', 'tick airtime');
    }
    const next = MPESA.some(key => this.ticked.get(key)) ? undefined : MPESA.find(canTick);
    if (next) return this.tick(page, 'mpesa', next, notes);
    this.waitFor(page, 'mpesa', MPESA.some(key => this.ticked.get(key)) ? 'tick one more answer' : 'tick an M-PESA answer');
  }

  private tick(page: SwapPage, tab: AnswerTab, key: string, notes: SwapNotes): void {
    this.tried.add(key);
    this.turn = null;
    void this.ask(page, { do: 'tick', tab, key, said: notes.answers[key]?.text ?? '' }).then(() => this.update());
  }

  private waitFor(page: SwapPage, tab: AnswerTab, text: string): void {
    this.turn = yours(text);
    if (this.tried.has(tab)) return;
    this.tried.add(tab);
    this.host.count('waited', page.step);
    void this.ask(page, { do: 'show', tab }).then(() => this.update());
  }

  private async fillForm(page: SwapPage, notes: SwapNotes, isFirst: boolean): Promise<void> {
    const { serial, note } = notes;
    const ok = await this.ask(page, { do: 'fill', serial, comments: note });
    if (isFirst && this.going) {
      this.going = false;
      if (ok) {
        this.filled = true;
        this.filledAt = Date.now();
        this.put = { serial, note };
        if (this.auto && this.canGoByItself()) {
          this.soon = setTimeout(() => {
            this.soon = undefined;
            const now = this.canGoByItself();
            if (now) void this.sendForm(now, true);
            this.update();
          }, HOLD_MS);
        }
      } else this.halt(LOOK_THERE);
    } else if (ok) this.put = { serial, note };
    this.update();
  }

  /** The notes, if everything passed without a Key Comment, and nothing changed since Swap was clicked. */
  private canGoByItself(): SwapNotes | null {
    const now = this.host.notes();
    const isClean = !this.highAlert && !this.page?.barred && this.results.caller?.kind === 'ok' && this.results.line?.kind === 'ok' && !this.comments.caller && !this.comments.line;
    return now && isClean && now.serial === this.firstSerial && !this.formProblem(now) ? now : null;
  }

  /** The form follows the notes for as long as it is open. */
  private followForm(page: SwapPage, notes: SwapNotes): void {
    if (this.asking || page.step !== 'form' || page.line !== notes.line) return;
    if (notes.serial !== this.put.serial || notes.note !== this.put.note) {
      this.put = { serial: notes.serial, note: notes.note };
      void this.fillForm(page, notes, false);
    }
  }

  /** What has to be put right before it can be sent, or null. */
  private formProblem(notes: SwapNotes): Say | null {
    const { page } = this;
    if (!page || !this.numbersMatch(page, notes)) return REDO;
    if (notes.todo) return yours(notes.todo);
    if (notes.declined) return DECLINED;
    if (!this.isWhole(notes.serial)) return this.serialSay(notes.serial);
    // While the page is being filled in, it is only a moment behind.
    if (page.serial !== notes.serial && !this.asking) return yours('SIMEX doesn’t match');
    return null;
  }

  private async sendForm(notes: SwapNotes, byItself = false): Promise<void> {
    const { page } = this;
    if (!page || page.step !== 'form' || this.sent || this.asking || page.serial !== notes.serial) return;
    const sent: Sent = { line: page.line, serial: notes.serial, ours: true, state: 'sending', says: '', note: this.put.note, at: 0 };
    this.sent = sent;
    this.filled = false;
    this.startLimit(STATUS_LIMIT_MS);
    this.update();
    const ok = await this.ask(page, { do: 'send', serial: notes.serial, caller: notes.caller });
    if (ok !== false) this.host.count(byItself ? 'sentAuto' : 'sent', 'form');
    if (ok === false && this.sent === sent && sent.state === 'sending' && this.page?.step === 'form') {
      // It was not clicked, so nothing was sent.
      this.sent = null;
      this.halt(LOOK_THERE);
    } else if (ok === null && this.sent === sent && sent.state === 'sending') this.end(sent, 'unsure');
    this.update();
  }

  /** Follows a swap that was sent, up to View 360's own answer. */
  private followSent(page: SwapPage): void {
    const { sent } = this;
    if (!sent || page.line !== sent.line) return;
    if (page.step === 'received') {
      const isReceived = /\breceived\b/i.test(page.says);
      if (!isReceived) {
        if (page.says) { this.end(sent, 'not'); sent.says = page.says; }
        return;
      }
      if (sent.state === 'sending') sent.state = 'received';
      if (!sent.ours || sent.state !== 'received' || this.asking || this.acted === 'received') return;
      sent.state = 'checking';
      this.acted = 'received';
      this.startLimit(STATUS_LIMIT_MS);
      void this.ask(page, { do: 'proceed' }).then(ok => {
        if (!ok && sent.state === 'checking' && this.page?.step === 'received') this.end(sent, 'unsure');
        this.update();
      });
    } else if (page.step === 'result' && page.says) {
      clearTimeout(this.limit);
      this.end(sent, page.swapped ? 'swapped' : 'not');
      sent.says = page.says;
    }
  }

  private view(notes: SwapNotes): SwapView {
    return { button: this.button(notes), chips: this.chips(notes), say: this.say(notes), silenced: this.shownComments, asked: this.asked };
  }

  private get shownComments(): SwapView['silenced'] {
    if (this.sent || !(this.going || this.filled)) return [];
    return [...this.silenced].map(side => ({ side, text: this.comments[side] ?? '' }));
  }

  private button(notes: SwapNotes): SwapView['button'] {
    const { sent } = this;
    if (sent) {
      if (sent.state === 'swapped') {
        if (this.leave) return { label: 'Home', look: 'go', ...(this.isAbout(sent, notes) && { done: 'Swapped' }) };
        return { label: 'Swapped', look: 'done' };
      }
      if (sent.ours && sent.state === 'sending') return { label: 'Sending…', look: '' };
      if (sent.ours && (sent.state === 'checking' || sent.state === 'received')) return { label: 'Checking…', look: '' };
      return { label: 'Swap', look: '' };
    }
    if (this.going || this.soon) return { label: 'Stop', look: 'stop' };
    if (this.filled) return { label: 'Send swap', look: this.formProblem(notes) || this.page?.serial !== notes.serial ? '' : 'go' };
    if (this.stuck) return { label: 'Stopped', look: '' };
    return { label: 'Swap', look: this.why(notes) ? '' : 'go' };
  }

  private chips(notes: SwapNotes): Record<string, Chip> {
    const chips: Record<string, Chip> = {};
    // Only Home is left of the last customer.
    if (this.sent?.state === 'swapped' && !this.isAbout(this.sent, notes)) return chips;
    const load: Chip = { kind: 'load', tip: 'View 360 is checking…', word: 'Checking' };
    for (const side of ['caller', 'line'] as const) {
      const result = this.results[side];
      if (!result || !notes[side]) continue;
      if (notes[side] !== this.checkedNumbers[side]) {
        chips[side] = { kind: 'warn', tip: 'Changed after View 360 checked it', word: 'Changed' };
      } else {
        const picked = this.stuck?.side === side && (this.stuck.reasons.length > 1 || this.stuck.fix) ? this.stuck.reasons.find(r => r.id === notes.declined) : undefined;
        const chip = picked ? { ...result, tip: 'View 360: Line Is Active not passed. You picked the reason', word: picked.name } : result;
        const comment = this.comments[side];
        // A comment shows for the whole swap, also one that it does not ask about.
        chips[side] = comment ? { kind: chip.kind === 'ok' ? 'warn' : chip.kind, tip: `Key Comment: ${comment}\n${chip.tip}`, word: chip.kind === 'ok' ? 'Comment' : chip.word } : chip;
      }
    }
    if (this.going && this.acted === 'calling') chips.caller = load;
    if (this.going && this.acted === 'callerChecks') chips.line = load;
    if (!chips.line && this.page?.barred && this.page.line === notes.line) chips.line = { kind: 'warn', tip: 'View 360: Call Barring', word: 'Barred' };
    for (const [key, on] of this.ticked) if (on) chips[key] = { kind: 'ok', tip: 'Ticked in View 360', word: '' };
    return chips;
  }

  private say(notes: SwapNotes): Say | null {
    const { sent, stuck, wantsWhy } = this;
    if (sent) {
      if (sent.state === 'not') return { title: 'View 360', text: sent.says, look: 'you', tone: 'warn' };
      if (sent.state === 'unsure') return { ...LOOK_THERE, text: 'check in View 360 if it was sent', tone: 'warn' };
      if (this.cannotLeave && this.leave) return yours('open Home in View 360');
      return wantsWhy && (sent.state === 'swapped' || sent.state === 'received') ? calm('Done', 'this swap was sent') : null;
    }
    if (stuck) return stuck.byHand ? (wantsWhy ? this.why(notes) : null) : this.stuckSay(stuck, notes) ?? (wantsWhy ? this.why(notes) : null);
    if (this.going) return this.turn;
    if (this.soon) return calm('Sending', 'Stop to check it first');
    // A Key Comment that shows is what there is to check.
    if (this.filled) return this.formProblem(notes) ?? (this.shownComments.length ? null : yours('check, then Send swap'));
    if (this.notice) return this.notice;
    const why = this.why(notes);
    if (!why) this.wantsWhy = false;
    return why && (wantsWhy || why.actions) ? why : null;
  }
}
