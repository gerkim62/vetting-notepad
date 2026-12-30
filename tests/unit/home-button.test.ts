import { describe, expect, it } from 'vitest';
import {
  CORNER, FULL_WIDTH, GREEN, HEIGHT, LOGO_GAP, MENU_GAP, MIN_GAP,
  chooseColours, chooseForm, logoEdge, logoInCorner, placement, type Form
} from '../../src/lib/home-button.js';

const bar = { left: 0, right: 1280, top: 0, height: 64 };

describe('which form the Home button takes', () => {
  it('is full when the space is roomy, with the gap asked for', () => {
    expect(chooseForm(400, LOGO_GAP, null)).toEqual({ compact: false, gap: LOGO_GAP });
  });

  it('is icon only when it is tight', () => {
    const form = chooseForm(LOGO_GAP * 2 + FULL_WIDTH - 1, LOGO_GAP, null);
    expect(form?.compact).toBe(true);
  });

  it('centres the icon when there is less room than the gap asks for', () => {
    expect(chooseForm(HEIGHT + 20, LOGO_GAP, null)).toEqual({ compact: true, gap: 10 });
  });

  it('is nothing at all when there is no room', () => {
    expect(chooseForm(MIN_GAP * 2 + HEIGHT - 1, LOGO_GAP, null)).toBeNull();
  });

  it('keeps the full form while it still fits, rather than following the threshold down', () => {
    const full: Form = { compact: false, gap: LOGO_GAP };
    const stillFits = LOGO_GAP + FULL_WIDTH + MIN_GAP;
    expect(chooseForm(stillFits, LOGO_GAP, full)?.compact).toBe(false);
    // From nothing on screen the same width would not be enough to go full.
    expect(chooseForm(stillFits, LOGO_GAP, null)?.compact).toBe(true);
    // One pixel under what the full form needs, and it gives way.
    expect(chooseForm(stillFits - 1, LOGO_GAP, full)?.compact).toBe(true);
  });

  it('does not go back to full the moment the space returns', () => {
    const compact: Form = { compact: true, gap: LOGO_GAP };
    expect(chooseForm(LOGO_GAP + FULL_WIDTH + MIN_GAP + 20, LOGO_GAP, compact)?.compact).toBe(true);
    expect(chooseForm(LOGO_GAP * 2 + FULL_WIDTH, LOGO_GAP, compact)?.compact).toBe(false);
  });

  it('keeps the icon rather than vanishing while it still fits', () => {
    const compact: Form = { compact: true, gap: MIN_GAP };
    expect(chooseForm(MIN_GAP + HEIGHT, MENU_GAP, compact)).not.toBeNull();
    expect(chooseForm(MIN_GAP + HEIGHT, MENU_GAP, null)).toBeNull();
    expect(chooseForm(MIN_GAP + HEIGHT - 1, MENU_GAP, compact)).toBeNull();
  });

  it('settles instead of flipping when the header reflows across the threshold', () => {
    // A header that wobbles a few pixels either side of where the full form stops fitting.
    const widths = [200, 204, 199, 205, 198, 203, 201, 206, 197, 204];
    let form = chooseForm(widths[0] ?? 0, LOGO_GAP, null);
    let changes = 0;
    for (const free of widths.slice(1)) {
      const next = chooseForm(free, LOGO_GAP, form);
      if (next?.compact !== form?.compact) changes += 1;
      form = next;
    }
    expect(changes).toBeLessThanOrEqual(1);
  });

  it('settles the same way at the narrow-window gap', () => {
    const widths = [136, 140, 135, 141, 137, 139, 138, 134];
    let form = chooseForm(widths[0] ?? 0, MENU_GAP, null);
    let changes = 0;
    for (const free of widths.slice(1)) {
      const next = chooseForm(free, MENU_GAP, form);
      if (next?.compact !== form?.compact) changes += 1;
      form = next;
    }
    expect(changes).toBeLessThanOrEqual(1);
  });
});

describe('which side of the logo Home goes on', () => {
  it('is the corner when the logo starts near the left edge', () => {
    expect(logoInCorner(20, 0, false)).toBe(true);
    expect(logoInCorner(CORNER + 1, 0, false)).toBe(false);
  });

  it('holds a corner already chosen through a few pixels of reflow', () => {
    expect(logoInCorner(CORNER + 1, 0, true)).toBe(true);
    expect(logoInCorner(CORNER + 20, 0, true)).toBe(false);
  });

  it('does not carry the button across the logo while the header settles', () => {
    const lefts = [46, 50, 45, 51, 47, 49];
    let corner = logoInCorner(lefts[0] ?? 0, 0, false);
    let changes = 0;
    for (const left of lefts.slice(1)) {
      const next = logoInCorner(left, 0, corner);
      if (next !== corner) changes += 1;
      corner = next;
    }
    expect(changes).toBe(0);
  });
});

describe('where the logo ends', () => {
  it('takes a picture sitting close to the text as part of the logo', () => {
    // The picture at 80–110 is close enough to the text to be part of the logo; the menu icon behind it is not.
    const edge = logoEdge(120, 0, [{ left: 80, right: 110 }, { left: 0, right: 40 }]);
    expect(edge).toEqual({ left: 80, previous: 40 });
  });

  it('stops at something that stands clear of the logo', () => {
    expect(logoEdge(120, 0, [{ left: 10, right: 50 }])).toEqual({ left: 120, previous: 50 });
  });

  it('falls back to the left edge of the bar when nothing is before it', () => {
    expect(logoEdge(120, 8, [])).toEqual({ left: 120, previous: 8 });
  });
});

describe('where the button is put', () => {
  it('sits a gap in from the edge, centred down the bar', () => {
    const at = placement(bar, 200, { compact: false, gap: LOGO_GAP });
    expect(at.left).toBe(248);
    expect(at.top).toBe(Math.round((64 - HEIGHT) / 2));
  });

  it('leans the dark corner halfway between the logo and Home', () => {
    const at = placement(bar, 200, { compact: false, gap: LOGO_GAP });
    expect(at.cornerWidth).toBe(200 + LOGO_GAP / 2 + 10);
  });
});

describe('the colours it uses', () => {
  it('is a white button on a coloured header, with the dark corner', () => {
    expect(chooseColours('rgb(53, 168, 57)')).toEqual({ background: '#fff', text: 'rgb(53, 168, 57)', corner: true });
  });

  it('is a green button when the header is light', () => {
    expect(chooseColours('rgb(255, 255, 255)')).toEqual({ background: GREEN, text: '#fff', corner: false });
  });

  it('is a green button when the header colour cannot be read', () => {
    expect(chooseColours('rgba(0, 0, 0, 0)').background).toBe(GREEN);
    expect(chooseColours('').corner).toBe(false);
  });
});
