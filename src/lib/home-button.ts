/**
 * The numbers behind the Home button on View 360: where the logo ends, which side Home goes on, which form it takes
 * and what colours it uses. Nothing here touches the page. It is handed measurements and gives back measurements, so
 * every decision can be checked without a header to render.
 */

/** The button's height, and the width it takes with the word "Home" beside the icon. */
export const HEIGHT = 38;
export const FULL_WIDTH = 106;
/** Space between the logo and Home on wide windows. */
export const LOGO_GAP = 48;
/** Space between the menu icon and Home on narrow windows. */
export const MENU_GAP = 16;
/** Tighter than this on either side: hide. */
export const MIN_GAP = 8;
/** Things closer than this to "VIEW360" belong to the logo. */
export const LOGO_PARTS_GAP = 24;
/** The logo counts as "in the corner" up to this far from the left. */
export const CORNER = 48;
/** How far past that a logo already taken for the corner stays there. */
export const CORNER_HOLD = 8;
/** How far the dark corner's edge leans. */
export const SLANT = 20;
export const GREEN = 'rgb(53, 168, 57)';

/** As much of a rectangle as these decisions need. A DOMRect is one of these. */
export interface Span { left: number; right: number }
export interface Bar { left: number; right: number; top: number; height: number }

/** `gap` is the clear space kept on the button's left. */
export interface Form { compact: boolean; gap: number }

export interface Colours { background: string; text: string; corner: boolean }

export interface Placement { left: number; top: number; cornerWidth: number }

/**
 * The left end of the whole logo (its picture and divider sit next to the text), and where the thing before it ends.
 * `before` is what lies to the left of the logo text, nearest first.
 */
export function logoEdge(logoLeft: number, barLeft: number, before: readonly Span[]): { left: number; previous: number } {
  let left = logoLeft;
  let previous = barLeft;
  for (const rect of before) {
    if (left - rect.right > LOGO_PARTS_GAP) {
      previous = rect.right;
      break;
    }
    left = Math.min(left, rect.left);
  }
  return { left, previous };
}

/**
 * Whether the logo sits in the left corner of the bar. This decides both which side of the logo Home goes on and
 * whether the dark corner shows, so once decided it is held through a few pixels of reflow: flipping it would carry
 * the button across the logo to the other side.
 */
export function logoInCorner(logoLeft: number, barLeft: number, current: boolean): boolean {
  return logoLeft - barLeft <= CORNER + (current ? CORNER_HOLD : 0);
}

/**
 * Full button if it fits, icon only if it is tight, nothing if there is no room — but the form already on screen is
 * kept while it still fits, so a header that reflows around the threshold cannot change the button's shape under the
 * hand reaching for it. Both floors are fit rules rather than a made-up dead zone: to stay as it is, the button needs
 * its left gap, its own width, and a little clear space on the right.
 */
export function chooseForm(free: number, gap: number, current: Form | null): Form | null {
  const needFull = gap * 2 + FULL_WIDTH;
  const holdFull = Math.min(needFull, gap + FULL_WIDTH + MIN_GAP);
  if (free >= (current && !current.compact ? holdFull : needFull)) return { compact: false, gap };

  const needCompact = MIN_GAP * 2 + HEIGHT;
  const holdCompact = Math.min(needCompact, MIN_GAP + HEIGHT);
  if (free < (current ? holdCompact : needCompact)) return null;
  // In tight space it sits centred in what is free rather than at the full gap.
  return { compact: true, gap: Math.min(gap, (free - HEIGHT) / 2) };
}

/** Where the button and the dark corner go, in page pixels. `from` is the edge the gap is measured from. */
export function placement(bar: Bar, from: number, form: Form): Placement {
  return {
    left: Math.round(from + form.gap),
    top: Math.round(bar.top + (bar.height - HEIGHT) / 2),
    // The slanted edge sits halfway between the logo and Home.
    cornerWidth: Math.round(from + form.gap / 2 + SLANT / 2 - bar.left)
  };
}

/** White button on a coloured header; green button if the header ever turns light or unclear. */
export function chooseColours(backgroundColor: string): Colours {
  const match = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(backgroundColor);
  const r = match ? Number(match[1]) : 255;
  const g = match ? Number(match[2]) : 255;
  const b = match ? Number(match[3]) : 255;
  const coloured = 0.299 * r + 0.587 * g + 0.114 * b < 160;
  return coloured
    ? { background: '#fff', text: backgroundColor, corner: true }
    : { background: GREEN, text: '#fff', corner: false };
}

/** The event home.ts listens for, and where Home is. Both names are also in swap.ts, which says the
 * same of itself: these three files agree by convention, not by import, to stay small. */
export const HOME_EVENT = 'vpad-go-home';
export const HOME_PATH = '/home';
/** How long View 360's own router gets before we navigate the plain way. swap.ts:169 allows the same. */
export const HOME_MS = 3000;

/** Ask View 360's router first, as the notepad's own Home does, so the page is not loaded again.
 * home.ts reaches that router from the MAIN world and is optional-chained throughout, so it does
 * nothing at all when `window.next.router` is absent, and says nothing about having failed. swap.ts
 * does not trust the event alone for that reason; neither does this. Dependencies are passed in so
 * the fallback can be tested without a real navigation, which jsdom will not perform. */
export function goHome(
  doc: Pick<Document, 'dispatchEvent'>,
  loc: { readonly pathname: string; assign: (path: string) => void },
  later: (run: () => void, ms: number) => void,
): void {
  doc.dispatchEvent(new Event(HOME_EVENT));
  later(() => { if (loc.pathname !== HOME_PATH) loc.assign(HOME_PATH); }, HOME_MS);
}
