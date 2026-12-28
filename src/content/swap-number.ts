/**
 * Fills the empty "Calling Number" box in View 360's own pop-up, once each time it opens. It clicks nothing: only the
 * Swap button in the notepad does that (see swap.ts).
 */
const BOX = '[role="dialog"] input[name="calling_number"]';
/** The pop-up may still be setting up its form when the box first appears. */
const SETTLE_MS = 250;

/** The box of the pop-up that is open and has had its one turn. */
let handled = false;

function openBox(): HTMLInputElement | null {
  const box = document.querySelector<HTMLInputElement>(BOX);
  return box && !box.closest('[aria-hidden="true"], [hidden]') ? box : null;
}
const isFree = (box: HTMLInputElement): boolean => box.value === '' && !box.disabled && !box.readOnly;

/** Safe to call often. `findNumber` gives nine digits, or '' when the caller's number is not certain. */
export async function fillCallingNumber(findNumber: () => Promise<string>): Promise<void> {
  if (!openBox()) {
    handled = false;
    return;
  }
  if (handled) return;
  handled = true;
  await new Promise(resolve => { setTimeout(resolve, SETTLE_MS); });
  const first = openBox();
  if (!first || !isFree(first)) return;
  const number = await findNumber();
  // Looked up again, because the agent may have typed or closed the pop-up in the meantime.
  const box = openBox();
  if (!number || !box || !isFree(box)) return;
  setLikeTyping(box, number);
  glow(box);
}

/** The page's own code only notices a value that arrives as an input event. */
export function setLikeTyping(box: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const kind = box instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
  const setter = Object.getOwnPropertyDescriptor(kind.prototype, 'value')?.set;
  if (setter) setter.call(box, value);
  else box.value = value;
  box.dispatchEvent(new Event('input', { bubbles: true }));
}

const hasBorder = (el: Element): boolean => {
  const { borderTopWidth, borderTopStyle } = getComputedStyle(el);
  return parseFloat(borderTopWidth) > 0 && borderTopStyle !== 'none';
};

/** The border may be drawn by the input, by a fieldset laid over it, or by a wrapper. */
function borderOf(box: HTMLInputElement): Element {
  if (hasBorder(box)) return box;
  const outline = box.parentElement?.querySelector(':scope > fieldset');
  if (outline && hasBorder(outline)) return outline;
  const wrapper = [box.parentElement, box.parentElement?.parentElement].find(el => el && el.tagName !== 'FORM' && hasBorder(el));
  return wrapper ?? box;
}

function glow(box: HTMLInputElement): void {
  if (typeof box.animate !== 'function' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  // Steps without a start or end, so it leaves from and returns to the field's own look, and changes no styles.
  const hold = (look: Keyframe): Keyframe[] => [{ ...look, offset: 0.18 }, { ...look, offset: 0.45 }];
  const timing = { duration: 1400, easing: 'ease-out' };
  const border = borderOf(box);
  // A fieldset lies over the text, so the background goes behind it.
  const background = border.tagName === 'FIELDSET' ? border.parentElement ?? box : border;
  border.animate(hold({ borderColor: '#35a839', boxShadow: '0 0 0 4px #35a83938' }), timing);
  background.animate(hold({ backgroundColor: '#e6f6e7' }), timing);
}
