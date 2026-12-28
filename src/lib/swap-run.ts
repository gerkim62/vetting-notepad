/**
 * Does a SIM swap in View 360 from the notes: decides the next click from what the pop-up shows, and what the notepad
 * says about it. It clicks nothing itself and knows nothing about the page or the form, so both are passed in.
 */
import {
  V360_SWAP_DO, answerText,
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
}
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
  /** A reason to pick, or nothing for carrying on with a barred line. */
  actions?: { label: string; reason?: SwapReason }[];
}
export interface SwapView {
  button: { label: string; look: '' | 'go' | 'stop' };
  /** 'caller', 'line' or the `v360` key of an answer. */
  chips: Record<string, Chip>;
  say: Say | null;
  /** Counts clicks on the button, so that a message that was closed comes back. */
  asked: number;
}
export interface SwapHost {
  /** null when the open type is not a swap. */
  notes(): SwapNotes | null;
  rules(): SwapRules;
  /** null when the page did not answer. */
  send(tab: number, command: SwapCommand): Promise<SwapReply | null>;
  show(view: SwapView | null): void;
  /** Puts an answer in the notes that the agent ticked in View 360. */
  fill(key: string, text: string): void;
  decline(reason: string): void;
  undecline(reason: string): void;
  sendsByItself(): boolean;
}

export const SERIAL_LENGTH = 20;
/** A double click on Swap must not stop it, and one on Stop must not send. */
export const STOP_AFTER_MS = 500;
export const SEND_AFTER_MS = 1000;
/** Longer than anything that was recorded: checks took up to 5 s and the final status up to 12 s. */
export const STEP_LIMIT_MS = 30_000;
export const STATUS_LIMIT_MS = 60_000;
/** A pop-up may be replaced by the next one. */
export const CLOSED_AFTER_MS = 1200;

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
const yours = (text: string): Say => ({ title: 'Your turn', text, look: 'you' });
const calm = (title: string, text: string): Say => ({ title, text, look: 'calm' });
const REDO = yours('number changed, redo');
const DECLINED = yours('a decline reason is picked');
const LOOK_THERE = yours('check View 360');

interface Stuck { side: 'caller' | 'line'; check: SwapCheck | null; reasons: SwapReason[]; picked: string; byHand: boolean }
interface Sent {
  line: string; serial: string; ours: boolean;
  state: 'sending' | 'received' | 'checking' | 'swapped' | 'not' | 'unsure';
  says: string;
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
  private stuck: Stuck | null = null;
  /** The barred line that the agent carries on with. */
  private carriedOn = '';
  private sent: Sent | null = null;
  private asked = 0;
  private wantsWhy = false;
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
    if (this.going) {
      if (now - this.startedAt > STOP_AFTER_MS) this.halt({ ...calm('Stopped', 'nothing was sent'), ms: 5000 });
    } else if (this.sent) this.wantsWhy = this.isOver(this.sent) || !this.sent.ours;
    else if (this.filled) {
      if (now - this.filledAt > SEND_AFTER_MS && !this.formProblem(notes)) void this.sendForm(notes);
    } else if (this.why(notes)) this.wantsWhy = true;
    else {
      this.going = true;
      this.startedAt = now;
      this.auto = this.host.sendsByItself();
      this.firstSerial = notes.serial;
      this.acted = null;
      this.notice = this.turn = null;
      this.wantsWhy = false;
      this.tried.clear();
    }
    this.update();
  }

  /** "Carry on" in the message about a barred line. */
  carryOn(): void {
    this.carriedOn = this.host.notes()?.line ?? '';
    this.update();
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
    if (next === this.tab) return;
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
    if (page) this.noticeStep(page, notes);
    else if (this.going || this.filled || this.isOpen) {
      // The tab was closed or left View 360.
      if (this.going) this.notice = LOOK_THERE;
      this.leaveScreen('none');
      if (this.sent && !this.isOver(this.sent)) this.sent.state = 'unsure';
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

  private get isOpen(): boolean { return this.step !== 'none'; }
  private isOver(sent: Sent): boolean { return sent.state === 'swapped' || sent.state === 'not' || sent.state === 'unsure'; }

  private leaveScreen(step: SwapStep): void {
    clearTimeout(this.limit);
    clearTimeout(this.closing);
    this.closing = undefined;
    this.step = step;
    this.acted = null;
    this.turn = null;
    if (!this.sent) this.wantsWhy = false;
    if (step !== 'form') this.filled = false;
    if (step === 'none') {
      this.going = false;
      this.judged.clear();
      this.ticked.clear();
      this.filledIn.clear();
    }
  }

  private noticeStep(page: SwapPage, notes: SwapNotes): void {
    const { step } = page, was = this.step;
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
        if (this.sent) this.closedAfterSending(this.sent);
        else if (wasGoing) this.notice = { ...calm('Stopped', 'nothing was sent'), ms: 5000 };
        this.update();
      }, CLOSED_AFTER_MS);
      return;
    }
    const isBack = ORDER.indexOf(step) < ORDER.indexOf(was);
    this.leaveScreen(step);
    this.notice = null;
    if (step === 'other') {
      if (this.going) this.halt(LOOK_THERE);
      return;
    }
    // The agent went back, so they have the wheel.
    if (isBack && this.going) this.halt({ ...calm('Stopped', 'nothing was sent'), ms: 5000 });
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
      this.sent = { line: page.line, serial: notes.serial, ours: false, state: 'received', says: '' };
    }
  }

  /** The checks start over, so what they said before is gone. */
  private newChecks(notes: SwapNotes): void {
    this.takeBackReason(notes);
    this.stuck = null;
    this.results = {};
    this.judged.clear();
    this.highAlert = false;
    if (this.sent && this.sent.state !== 'swapped') this.sent = null;
  }

  private takeBackReason(notes: SwapNotes): void {
    if (this.stuck?.reasons.some(r => r.id === notes.declined)) {
      this.host.undecline(notes.declined);
      this.again = true;
    }
  }

  private closedAfterSending(sent: Sent): void {
    if (sent.state === 'checking') Object.assign(sent, { state: 'received', ours: false });
    else if (sent.state === 'sending') sent.state = 'unsure';
    // Once the agent has seen it, a swap that did not go through may be tried again.
    else if (sent.state === 'not' || sent.state === 'unsure') this.sent = null;
  }

  /** Drops what was about another customer. */
  private forget(notes: SwapNotes): void {
    const { sent, isOpen, checkedNumbers: was } = this;
    if (sent && !isOpen && (notes.line !== sent.line || notes.serial !== sent.serial)) this.sent = null;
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
    if (!side || !page.checked || this.judged.has(page.step)) return;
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
      this.results[side] = { kind: 'ok', tip: `View 360: ${allPassed}`, word: '' };
      return;
    }
    const rules = this.host.rules()[side];
    const reasonsOf = (c: SwapCheck): SwapReason[] => (c.key && rules[c.key]) || [];
    // A reason that also holds for agent lines comes first, then one that is certain.
    const rank = (c: SwapCheck): number => {
      const reasons = reasonsOf(c);
      return reasons.length === 0 ? 3 : reasons.length > 1 ? 2 : reasons[0]?.notForAgents ? 1 : 0;
    };
    const check = [...bad].sort((a, b) => rank(a) - rank(b))[0] ?? null;
    const [word, words] = (check?.key && WORDS[side][check.key]) || ['Failed', check ? `${check.name} not passed` : 'not all checks passed'];
    const reasons = check ? reasonsOf(check) : [];
    const only = reasons.length === 1 ? reasons[0] : undefined;
    this.results[side] = { kind: 'bad', tip: `View 360: ${words}${reasons.length > 1 ? this.exempt(reasons) : ''}`, word };
    this.stuck = { side, check, reasons, picked: '', byHand: false };
    this.going = false;
    if (only && !notes.declined && notes[side] === this.checkedNumbers[side]) {
      this.stuck.picked = only.id;
      this.host.decline(only.id);
      this.again = true;
    }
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

  private halt(notice: Say | null): void {
    this.going = false;
    this.turn = null;
    clearTimeout(this.limit);
    this.notice = notice;
  }

  /** Why Swap cannot start, or null. */
  private why(notes: SwapNotes): Say | null {
    const { page } = this;
    if (this.stuck) {
      return this.stuck.byHand ? calm('Stopped', 'carry on in View 360') : this.stuckSay(this.stuck, notes) ?? calm('Stopped', 'declined');
    }
    if (page?.barred && page.line === notes.line && this.carriedOn !== notes.line) return this.barredSay();
    if (notes.todo) return yours(notes.todo);
    if (notes.declined) return DECLINED;
    if (!this.isWhole(notes.serial)) return this.serialSay(notes.serial);
    if (!page || page.line !== notes.line) return yours('line isn’t the one in 360');
    if (page.step === 'other') return yours('close the window in 360');
    return null;
  }

  private isWhole(serial: string): boolean { return serial.length === SERIAL_LENGTH && /^\d+$/.test(serial); }
  private serialSay(serial: string): Say {
    return yours(serial.length === SERIAL_LENGTH ? 'SIMEX has letters in it' : `SIMEX has ${serial.length} of ${SERIAL_LENGTH} digits`);
  }
  private barredSay(): Say {
    return { title: 'CBS', text: 'check why barred', look: 'you', tone: 'warn', actions: [{ label: 'Carry on' }] };
  }

  private stuckSay(stuck: Stuck, notes: SwapNotes): Say | null {
    const { reasons } = stuck, first = reasons[0];
    if (reasons.length > 1) {
      if (reasons.some(r => r.id === notes.declined)) return null;
      return { title: 'Which one?', text: '', look: 'you', tone: 'warn', actions: reasons.map(r => ({ label: r.name, reason: r })) };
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
      if (this.judged.has(step)) this.click(page, { do: 'proceed' });
      else this.startLimit();
      return;
    }
    if (step === 'answers') return this.answer(page, notes);
    if (step === 'form') return void this.fillForm(page, notes, true);
  }

  private startLimit(ms = STEP_LIMIT_MS): void {
    clearTimeout(this.limit);
    this.limit = setTimeout(() => {
      if (this.sent) {
        if (!this.isOver(this.sent)) this.sent.state = 'unsure';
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
        const now = this.host.notes();
        const isClean = !this.highAlert && !this.page?.barred && this.results.caller?.kind === 'ok' && this.results.line?.kind === 'ok';
        if (this.auto && now && isClean && now.serial === this.firstSerial && now.serial === serial && !this.formProblem(now)) return this.sendForm(now);
      } else this.halt(LOOK_THERE);
    } else if (ok) this.put = { serial, note };
    this.update();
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

  private async sendForm(notes: SwapNotes): Promise<void> {
    const { page } = this;
    if (!page || page.step !== 'form' || this.sent || this.asking || page.serial !== notes.serial) return;
    const sent: Sent = { line: page.line, serial: notes.serial, ours: true, state: 'sending', says: '' };
    this.sent = sent;
    this.filled = false;
    this.startLimit(STATUS_LIMIT_MS);
    this.update();
    const ok = await this.ask(page, { do: 'send', serial: notes.serial, caller: notes.caller });
    if (ok === false && this.sent === sent && sent.state === 'sending' && this.page?.step === 'form') {
      // It was not clicked, so nothing was sent.
      this.sent = null;
      this.halt(LOOK_THERE);
    } else if (ok === null && this.sent === sent && sent.state === 'sending') sent.state = 'unsure';
    this.update();
  }

  /** Follows a swap that was sent, up to View 360's own answer. */
  private followSent(page: SwapPage): void {
    const { sent } = this;
    if (!sent || page.line !== sent.line) return;
    if (page.step === 'received') {
      const isReceived = /\breceived\b/i.test(page.says);
      if (!isReceived) {
        if (page.says) { sent.state = 'not'; sent.says = page.says; }
        return;
      }
      if (sent.state === 'sending') sent.state = 'received';
      if (!sent.ours || sent.state !== 'received' || this.asking || this.acted === 'received') return;
      sent.state = 'checking';
      this.acted = 'received';
      this.startLimit(STATUS_LIMIT_MS);
      void this.ask(page, { do: 'proceed' }).then(ok => {
        if (!ok && sent.state === 'checking' && this.page?.step === 'received') sent.state = 'unsure';
        this.update();
      });
    } else if (page.step === 'result' && page.says) {
      clearTimeout(this.limit);
      sent.state = page.swapped ? 'swapped' : 'not';
      sent.says = page.says;
    }
  }

  private view(notes: SwapNotes): SwapView {
    return { button: this.button(notes), chips: this.chips(notes), say: this.say(notes), asked: this.asked };
  }

  private button(notes: SwapNotes): SwapView['button'] {
    const { sent } = this;
    if (sent) {
      if (sent.state === 'swapped') return { label: '✓ Swapped', look: '' };
      if (sent.ours && sent.state === 'sending') return { label: 'Sending…', look: '' };
      if (sent.ours && (sent.state === 'checking' || sent.state === 'received')) return { label: 'Checking…', look: '' };
      return { label: 'Swap', look: '' };
    }
    if (this.going) return { label: 'Stop', look: 'stop' };
    if (this.filled) return { label: 'Send swap', look: this.formProblem(notes) || this.page?.serial !== notes.serial ? '' : 'go' };
    if (this.stuck) return { label: 'Stopped', look: '' };
    return { label: 'Swap', look: this.why(notes) ? '' : 'go' };
  }

  private chips(notes: SwapNotes): Record<string, Chip> {
    const chips: Record<string, Chip> = {};
    const load: Chip = { kind: 'load', tip: 'View 360 is checking…', word: 'Checking' };
    for (const side of ['caller', 'line'] as const) {
      const result = this.results[side];
      if (!result || !notes[side]) continue;
      if (notes[side] !== this.checkedNumbers[side]) {
        chips[side] = { kind: 'warn', tip: 'Changed after View 360 checked it', word: 'Changed' };
      } else {
        const picked = this.stuck?.side === side && this.stuck.reasons.length > 1 ? this.stuck.reasons.find(r => r.id === notes.declined) : undefined;
        chips[side] = picked ? { ...result, tip: 'View 360: Line Is Active not passed. You picked the reason', word: picked.name } : result;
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
      return wantsWhy && (sent.state === 'swapped' || sent.state === 'received') ? calm('Done', 'this swap was sent') : null;
    }
    if (stuck) return stuck.byHand ? (wantsWhy ? this.why(notes) : null) : this.stuckSay(stuck, notes) ?? (wantsWhy ? this.why(notes) : null);
    if (this.going) return this.turn;
    if (this.filled) return this.formProblem(notes) ?? yours('check, then Send swap');
    if (this.notice) return this.notice;
    const why = this.why(notes);
    if (!why) this.wantsWhy = false;
    return why && (wantsWhy || why.actions) ? why : null;
  }
}
