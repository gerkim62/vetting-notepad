import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/*
 * The small text of the panel, as it is now.
 *
 * Every number here was measured in a real browser: the built extension in Chrome, the panel at 296 px,
 * all 20 vetting types, in the light theme and in the dark theme. The test reads the colours from
 * panel.css and works out the same ratios again, so that the file keeps what was measured and tells
 * anybody who changes a colour what that colour does to the text.
 *
 * WCAG AA asks for 4.5:1 for small text. The pairs below that do not reach it are marked `aa: false`.
 * They are held, not approved: the fix is a proposal and the user must say yes first.
 */

const css = readFileSync('src/panel.css', 'utf8');

/** Reads a theme token out of panel.css. `after` names the line that starts the block to read. */
function token(name: string, after: string): string {
  const from = css.indexOf(after);
  expect(from, `panel.css has no "${after}"`).toBeGreaterThan(-1);
  const found = new RegExp(`--${name}:\\s*(#[0-9a-f]{3,8})`, 'i').exec(css.slice(from));
  expect(found, `panel.css has no --${name} after "${after}"`).not.toBeNull();
  return found![1].toLowerCase();
}

const toLinear = (part: number): number => {
  const v = part / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};

/** The relative luminance of a #rrggbb colour, as WCAG works it out. */
function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return 0.2126 * toLinear((n >> 16) & 255) + 0.7152 * toLinear((n >> 8) & 255) + 0.0722 * toLinear(n & 255);
}

/** The contrast of two colours, 1 to 21, to two decimal places. */
function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return Math.round(((light + 0.05) / (dark + 0.05)) * 100) / 100;
}

const LIGHT = '/* Light Theme */';
const DARK = '[data-theme="dark"] {';

type Pair = { what: string; text: string; back: string; ratio: number; aa: boolean };

/** The light theme. Its tokens are read from the block after the "Light Theme" comment. */
const light = (): Pair[] => {
  const dim = token('text-dim', LIGHT);
  const muted = token('text-muted', LIGHT);
  const hover = token('bg-hover', LIGHT);
  const panel = token('bg-panel', LIGHT);
  return [
    // "Clear", when there is nothing to clear: panel.css `.btn-clear.idle`. The worst pair in the panel.
    { what: 'Clear, when it is idle', text: dim, back: hover, ratio: 2.34, aa: false },
    // "Secondary" and the other dividers, the 0/2 pill, and the 8/20 counters of a field.
    { what: 'the small grey text on the panel', text: dim, back: panel, ratio: 2.56, aa: false },
    // The type bar, the chips, "Done", "Decline", and the second line of a saved organization.
    { what: 'the muted text on a grey part', text: muted, back: hover, ratio: 4.34, aa: false },
    { what: 'the muted text on the panel', text: muted, back: panel, ratio: 4.76, aa: true }
  ];
};

/** The dark theme. Its tokens are read from the `[data-theme="dark"]` block. */
const dark = (): Pair[] => {
  const dim = token('text-dim', DARK);
  const muted = token('text-muted', DARK);
  const hover = token('bg-hover', DARK);
  const panel = token('bg-panel', DARK);
  return [
    { what: 'Clear, when it is idle', text: dim, back: hover, ratio: 2.81, aa: false },
    { what: 'the small grey text on the panel', text: dim, back: panel, ratio: 3.67, aa: false },
    { what: 'the muted text on a grey part', text: muted, back: hover, ratio: 5.35, aa: true },
    { what: 'the muted text on the panel', text: muted, back: panel, ratio: 6.99, aa: true }
  ];
};

const AA_SMALL = 4.5;

describe('what the small text of the panel reads like', () => {
  for (const theme of [{ name: 'light', pairs: light }, { name: 'dark', pairs: dark }]) {
    for (const pair of theme.pairs()) {
      it(`${theme.name}: ${pair.what} is ${pair.ratio}:1`, () => {
        expect(contrast(pair.text, pair.back)).toBe(pair.ratio);
        expect(contrast(pair.text, pair.back) >= AA_SMALL).toBe(pair.aa);
      });
    }
  }

  it('the dark theme and the automatic theme hold the same colours', () => {
    const auto = '@media (prefers-color-scheme: dark)';
    for (const name of ['text-dim', 'text-muted', 'bg-hover', 'bg-panel']) {
      expect(token(name, auto), name).toBe(token(name, DARK));
    }
  });
});

describe('the colour of a saved organization', () => {
  /*
   * The round mark of a saved organization takes its hue from the name, so every hue of the wheel can
   * appear. The colour is oklch with one fixed lightness, which is why the white letters on it read the
   * same whatever the name: measured in Chrome, 5.40:1 at the worst hue and 6.43:1 at the best.
   * This test holds the lightness, because a change to it changes every one of those 360 colours.
   */
  it('keeps one lightness for every hue', () => {
    const found = /\.ct-av\s*{[^}]*oklch\(\s*([\d.]+)\s+([\d.]+)/.exec(css);
    expect(found, 'panel.css has no oklch colour for .ct-av').not.toBeNull();
    expect(Number(found![1])).toBe(0.5);
    expect(Number(found![2])).toBe(0.115);
  });
});
