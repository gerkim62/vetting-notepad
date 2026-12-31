type Box = HTMLInputElement | HTMLTextAreaElement;
interface Log { now: string; past: string[]; future: string[]; kind: string; at: number }

const BURST_MS = 1000;
const MOST = 100;

/**
 * Ctrl+Z and Ctrl+Y for the boxes that match, each with its own history.
 * The browser keeps one for the whole page and knows nothing of text that was put in by a button,
 * so its Ctrl+Z after a paste would leave the pasted text and silently change another box.
 * Returns a function to call before and after such a change, so that it is one step.
 */
export function attachFieldUndo(root: HTMLElement, selector: string): (box: Box) => void {
  const logs = new WeakMap<Box, Log>();
  let isStepping = false;

  const boxOf = (target: EventTarget | null): Box | null =>
    (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) && target.matches(selector) ? target : null;

  const push = (log: Log, now: string): void => {
    log.past.push(log.now);
    if (log.past.length > MOST) log.past.shift();
    log.now = now;
    log.future = [];
  };
  /** The history of a box, brought up to date with text that was put in without typing. */
  const logOf = (box: Box): Log => {
    let log = logs.get(box);
    if (!log) logs.set(box, log = { now: box.value, past: [], future: [], kind: '', at: 0 });
    if (log.now !== box.value) { push(log, box.value); log.kind = ''; }
    return log;
  };
  const step = (box: Box, isRedo: boolean): void => {
    const log = logOf(box);
    const [from, to] = isRedo ? [log.future, log.past] : [log.past, log.future];
    const next = from.pop();
    if (next === undefined) return;
    to.push(log.now);
    log.now = box.value = next;
    log.kind = '';
    isStepping = true;
    box.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: isRedo ? 'historyRedo' : 'historyUndo' }));
    isStepping = false;
    // The box may keep it in another form, such as digits only.
    log.now = box.value;
  };

  root.addEventListener('focusin', e => { const box = boxOf(e.target); if (box) logOf(box); });
  root.addEventListener('beforeinput', e => {
    // From the browser's own menu. It would undo whatever was typed last, anywhere.
    const isRedo = e.inputType === 'historyRedo';
    const box = boxOf(isRedo || e.inputType === 'historyUndo' ? document.activeElement : e.target);
    if (!box) return;
    if (!isRedo && e.inputType !== 'historyUndo') { logOf(box); return; }
    e.preventDefault();
    step(box, isRedo);
  }, true);
  // On the way up, so that the box has already been cleaned.
  root.addEventListener('input', e => {
    const box = boxOf(e.target);
    if (!box || isStepping) return;
    const log = logs.get(box) ?? logOf(box);
    if (log.now === box.value) return;
    const kind = e instanceof InputEvent && /^(insertText|deleteContent)/.test(e.inputType) ? e.inputType : '';
    const isSameBurst = kind !== '' && kind === log.kind && e.timeStamp - log.at < BURST_MS;
    if (isSameBurst) { log.now = box.value; log.future = []; } else push(log, box.value);
    log.kind = kind;
    log.at = e.timeStamp;
  });
  root.addEventListener('keydown', e => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    const key = e.key.toLowerCase();
    const box = key === 'z' || (key === 'y' && !e.shiftKey) ? boxOf(e.target) : null;
    if (!box) return;
    e.preventDefault();
    step(box, key === 'y' || e.shiftKey);
  });
  return box => { logOf(box); };
}
