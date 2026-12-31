/**
 * A Home button for View 360. Visual only: the click does nothing yet.
 *
 * Rules this file keeps:
 *  1. It never changes View 360's own elements, styles or settings. It only adds one element of its own (the button,
 *     and a dark corner behind the logo on wide windows).
 *  2. It assumes nothing about View 360's class names, sizes or colours. It looks at what is on screen and fits
 *     around it.
 *  3. If anything looks unfamiliar, it hides itself.
 *
 * Everything it reads from the page is measured here; the decisions made from those measurements are in
 * lib/home-button.ts, where they can be tested without a header. view360.ts starts it.
 */
import {
  FULL_WIDTH, HEIGHT, HOME_PATH, LOGO_GAP, MENU_GAP, SLANT, chooseColours, chooseForm, goHome, logoEdge,
  logoInCorner, placement, type Bar, type Form
} from '../lib/home-button.js';

const TAG = 'view360-home-button';
/** ms between checks for layout changes. */
const CHECK_EVERY = 1000;
const MAX_RESTORES = 5;
const MAX_ERRORS = 3;

function onHomeClick(): void {
  goHome(document, window.location, (run, ms) => { window.setTimeout(run, ms); });
}

const CSS = `
:host { all: initial; display: contents; }
[hidden] { display: none !important; }
.corner {
  position: fixed;
  pointer-events: none;
  clip-path: polygon(0 0, 100% 0, calc(100% - ${SLANT}px) 100%, 0 100%);
  /* Darkens the green underneath but leaves white text white. */
  background: rgb(235, 188, 239);
  mix-blend-mode: color-burn;
}
button {
  position: fixed;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  width: ${FULL_WIDTH}px;
  height: ${HEIGHT}px;
  margin: 0;
  padding: 0 4px 0 0;
  border: 0;
  border-radius: ${HEIGHT / 2}px;
  font-size: 15px;
  font-weight: 700;
  line-height: 1;
  white-space: nowrap;
  box-shadow: 0 2px 6px rgba(0, 0, 0, .2);
  cursor: pointer;
  transition: transform .15s ease, box-shadow .15s ease;
}
button.compact { width: ${HEIGHT}px; padding: 0; }
button.compact span { display: none; }
button:hover {
  transform: translateY(-1px);
  box-shadow: 0 4px 10px rgba(0, 0, 0, .22);
}
button:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
svg { flex: none; }
@media (prefers-reduced-motion: reduce) {
  button { transition: none; }
  button:hover { transform: none; }
}
@media print { .corner, button { display: none; } }
`;

const HOUSE = 'M10 19v-5h4v5c0 .55.45 1 1 1h3c.55 0 1-.45 1-1v-7h1.7c.46 0 .68-.57.33-.87L12.67 3.6c-.38-.34-.96-.34-1.34 0l-8.36 7.53c-.34.3-.13.87.33.87H5v7c0 .55.45 1 1 1h3c.55 0 1-.45 1-1z';

function createIcon(): SVGSVGElement {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', '21');
  svg.setAttribute('height', '21');
  svg.setAttribute('fill', 'currentColor');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', HOUSE);
  svg.append(path);
  return svg;
}

function createButton(): HTMLButtonElement {
  const label = document.createElement('span');
  label.textContent = 'Home';

  const button = document.createElement('button');
  button.type = 'button';
  button.title = 'Home';
  button.setAttribute('aria-label', 'Home');
  button.hidden = true;
  button.append(createIcon(), label);
  button.addEventListener('click', onHomeClick);
  return button;
}

// ---- Looking at the page (read only) ----

/** A bar across the top of the window that stays put when scrolling. */
function findHeader(): HTMLElement | null {
  for (const el of document.querySelectorAll('header, [role="banner"]')) {
    if (!(el instanceof HTMLElement)) continue;
    const rect = el.getBoundingClientRect();
    if (
      ['fixed', 'sticky'].includes(getComputedStyle(el).position) &&
      rect.width >= document.documentElement.clientWidth * 0.75 &&
      rect.height >= HEIGHT + 6 &&
      rect.height <= 140 &&
      Math.abs(rect.top) <= 2
    ) return el;
  }
  return null;
}

interface Item { el: Element; rect: DOMRect }

interface Spot { form: Form; bar: Bar; from: number; inCorner: boolean; logo: Element }

/**
 * Home always goes on the left, in the first free space:
 *  - logo in the left corner (wide window): right after the logo
 *  - logo further in (narrow window): right after the menu icon, before the logo
 *
 * `was` is the form and the side chosen last time, which are kept while they still hold (see lib/home-button.ts).
 */
function findSpot(header: HTMLElement, was: { form: Form | null; inCorner: boolean }): Spot | null {
  const rect = header.getBoundingClientRect();
  const bar: Bar = { left: rect.left, right: rect.right, top: rect.top, height: rect.height };
  const top = bar.top + (bar.height - HEIGHT) / 2;

  const items: Item[] = [...header.querySelectorAll('*')]
    .filter(el => el.childElementCount === 0)
    // For something inside a button or link, measure the whole button.
    .map(el => ({ el, rect: (el.closest('button, a') ?? el).getBoundingClientRect() }))
    .filter(({ rect: r }) => r.width > 0 && r.height > 0)
    .filter(({ rect: r }) => r.bottom > top && r.top < top + HEIGHT)
    .filter(({ rect: r }) => !(r.left <= bar.left && r.right >= bar.right));

  const logo =
    items.find(({ el }) => /view\s*360/i.test(el.textContent ?? '')) ??
    items.find(({ el }) => el instanceof HTMLImageElement && /safaricom|logo/i.test(`${el.alt} ${el.src}`));
  if (!logo) return null;

  const before = items
    .filter(({ rect: r }) => r.right <= logo.rect.left)
    .sort((a, b) => b.rect.right - a.rect.right)
    .map(({ rect: r }) => r);
  const edge = logoEdge(logo.rect.left, bar.left, before);

  const atCorner = logoInCorner(edge.left, bar.left, was.inCorner);
  const leftSide = () => ({ from: edge.previous, to: edge.left, gap: MENU_GAP, right: false });
  const rightSide = () => {
    const from = logo.rect.right;
    const to = Math.min(
      bar.right,
      ...items.filter(({ el, rect: r }) => el !== logo.el && r.right > from).map(({ rect: r }) => r.left)
    );
    return { from, to, gap: LOGO_GAP, right: true };
  };

  // Where the logo sits says which side to try first, not which side has room. A logo set in from the
  // edge still leaves the rest of the bar to its right; without this the button hides beside a crowded
  // menu while most of the header is empty. The dark corner stays tied to a logo really in the corner.
  for (const side of atCorner ? [rightSide(), leftSide()] : [leftSide(), rightSide()]) {
    const form = chooseForm(side.to - side.from, side.gap, was.form);
    if (form) return { form, bar, from: side.from, inCorner: atCorner && side.right, logo: logo.el };
  }
  return null;
}

// ---- Our own element ----

let running = false;

/**
 * What the button needs from the browser. In the spirit of rule 3: somewhere these are missing is not a page it
 * should be drawing on, so it stays away rather than half-working.
 */
function supported(): boolean {
  return typeof requestIdleCallback === 'function' && typeof ResizeObserver === 'function';
}

export function startHomeButton(): void {
  // Already added (for example, view360.ts was loaded twice).
  if (running || !supported() || document.querySelector(TAG)) return;
  running = true;
  // Let the site finish starting up before adding anything.
  if (document.readyState === 'complete') startWhenIdle();
  else window.addEventListener('load', startWhenIdle, { once: true });
}

function startWhenIdle(): void {
  requestIdleCallback(start, { timeout: 2000 });
}

function start(): void {
  const host = document.createElement(TAG);
  const button = createButton();
  const corner = document.createElement('div');
  corner.className = 'corner';
  corner.hidden = true;

  // The shadow root keeps our styles and the site's styles apart.
  const shadow = host.attachShadow({ mode: 'open' });
  const style = document.createElement('style');
  style.textContent = CSS;
  shadow.append(style, corner, button);

  let frame = 0;
  let errors = 0;
  let restores = 0;
  let watched: HTMLElement | null = null;
  let stopped = false;
  /** The form and the side on screen now, held while they still hold. null once the button is hidden. */
  let form: Form | null = null;
  let inCorner = false;
  /** What was last written to the styles, so an unchanged layout writes nothing. */
  let written = '';

  function hide(): void {
    button.hidden = true;
    corner.hidden = true;
    form = null;
    written = '';
  }

  function place(): void {
    // Already there: a Home button on /home has nothing to offer, and its click would be a no-op.
    // place() is on a 1s poll as well as the observers, so a client-side route change is picked up
    // without listening to the site's router.
    if (location.pathname === HOME_PATH) {
      hide();
      return;
    }
    const header = findHeader();
    if (header !== watched) {
      resizes.disconnect();
      if (header) resizes.observe(header);
      watched = header;
    }

    const spot = header && findSpot(header, { form, inCorner });
    if (!spot || !header) {
      hide();
      return;
    }
    form = spot.form;
    inCorner = spot.inCorner;

    const colours = chooseColours(getComputedStyle(header).backgroundColor);
    // Same level as the header, so every menu or pop-up of theirs opens on top of us.
    const level = getComputedStyle(header).zIndex;
    const at = placement(spot.bar, spot.from, spot.form);
    const family = getComputedStyle(spot.logo).fontFamily;
    const showCorner = spot.inCorner && colours.corner;

    // Nothing moved since the last check: leave the page alone.
    const now = JSON.stringify([at, spot.bar, level, colours, family, spot.form.compact, showCorner]);
    if (now === written) return;
    written = now;

    button.classList.toggle('compact', spot.form.compact);
    Object.assign(button.style, {
      left: `${at.left}px`,
      top: `${at.top}px`,
      zIndex: level,
      background: colours.background,
      color: colours.text,
      fontFamily: family
    });
    button.hidden = false;

    // Dark corner behind the logo, wide windows only.
    corner.hidden = !showCorner;
    Object.assign(corner.style, {
      left: `${spot.bar.left}px`,
      top: `${spot.bar.top}px`,
      width: `${at.cornerWidth}px`,
      height: `${spot.bar.height}px`,
      zIndex: level
    });
  }

  function stop(): void {
    // Cancel any check already queued, or it would put the button back.
    stopped = true;
    cancelAnimationFrame(frame);
    clearInterval(timer);
    resizes.disconnect();
    window.removeEventListener('resize', schedule);
    host.remove();
  }

  function check(): void {
    frame = 0;
    if (stopped) return;
    try {
      if (!host.isConnected) {
        // The site removed the button: put it back a few times, then give up.
        if (restores >= MAX_RESTORES) {
          stop();
          return;
        }
        restores += 1;
        written = '';
        document.documentElement.append(host);
      }
      place();
    } catch {
      hide();
      errors += 1;
      if (errors >= MAX_ERRORS) stop();
    }
  }

  function schedule(): void {
    if (!frame && !stopped) frame = requestAnimationFrame(check);
  }

  const resizes = new ResizeObserver(schedule);
  const timer = setInterval(schedule, CHECK_EVERY);
  window.addEventListener('resize', schedule, { passive: true });

  // Next to <body>, not inside it, so the button stays out of the app's own content. Everything it changes after
  // that sits inside the shadow root, where view360.ts's own observer of the page cannot see it.
  document.documentElement.append(host);
  schedule();
}
