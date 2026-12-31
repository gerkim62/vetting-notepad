import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/*
 * How the two scrolling parts of the panel differ, as they do now.
 *
 * Measured in a real browser: the built extension in Chrome, the panel at 282 px, which is the narrow
 * end of the real width, all 20 vetting types, light and dark.
 *
 * The main form and the Paybill screen scroll in different ways, and the difference shows on screen.
 * This test holds the two rules so that a change to either one is seen.
 */

const css = readFileSync('src/panel.css', 'utf8');

/** The body of the rule for exactly this selector, which must start a line of panel.css. */
function rule(selector: string): string {
  const found = new RegExp(`^${selector.replace(/[.#*+?^$()|[\]\\]/g, '\\$&')}\\s*{([^}]*)}`, 'm').exec(css);
  expect(found, `panel.css has no rule that starts a line for ${selector}`).not.toBeNull();
  return found![1];
}

describe('how the panel scrolls', () => {
  /*
   * The main form keeps room for its scrollbar at all times, so its right edge never moves.
   * Measured at 282 px: the rows of the main form end at x = 266.
   */
  it('the main form keeps the room for its scrollbar', () => {
    expect(rule('#mainForm')).toContain('scrollbar-gutter: stable');
  });

  /*
   * The Paybill screen used to hide its scrollbar: its rows ended at x = 276, 10 px further out than
   * every one of the other 19 types, and a list too long to fit showed nothing at all to say so.
   * Measured then with 20 saved organizations at 282 x 820: 1174 px of list in a 703 px box, so 471 px
   * below the fold, and the width of the scrollbar was 0. It now scrolls as the main form does.
   */
  it('the Paybill screen shows its scrollbar and keeps the room for it', () => {
    const ctMain = rule('.ct-main');
    expect(ctMain).toContain('overflow-y: auto');
    expect(ctMain).toContain('scrollbar-gutter: stable');
    expect(ctMain).not.toContain('scrollbar-width: none');
  });

  it('so the two screens agree', () => {
    const keepsRoom = (selector: string) => rule(selector).includes('scrollbar-gutter: stable');
    // The decision this test used to ask for: both screens scroll the same way.
    expect([keepsRoom('.ct-main'), keepsRoom('#mainForm')]).toEqual([true, true]);
  });
});

describe('the quick notes dock', () => {
  /*
   * The dock floats over whatever is under it. On the Paybill screen with a long list it was measured
   * sitting over two saved rows, covering the last 3 px of their width. It is above them: z-index 80.
   */
  it('floats above the rest of the screen', () => {
    expect(rule('.quick-dock')).toMatch(/z-index:\s*80/);
  });
});
