import { readFileSync } from 'node:fs';
import { describe, it, expect, beforeEach } from 'vitest';
import { renderIcon, initIcons } from '../../src/lib/icons.js';

describe('Unified Lucide Icon Provider', () => {
  it('renders SVG HTML string for valid Lucide icon', () => {
    const svg = renderIcon('Copy', { size: 14, class: 'test-class' });
    expect(svg).toContain('<svg');
    expect(svg).toContain('width="14"');
    expect(svg).toContain('height="14"');
    expect(svg).toContain('lucide-copy');
    expect(svg).toContain('test-class');
    expect(svg).toContain('</svg>');
  });

  it('renders Phone and Flag icons instead of emojis', () => {
    const phoneSvg = renderIcon('Phone', { size: 16 });
    expect(phoneSvg).toContain('lucide-phone');

    const flagSvg = renderIcon('Flag', { size: 16 });
    expect(flagSvg).toContain('lucide-flag');
  });

  it('renders Shield icons for pre-checks', () => {
    const shieldSvg = renderIcon('Shield', { size: 12 });
    expect(shieldSvg).toContain('lucide-shield');

    const alertSvg = renderIcon('ShieldAlert', { size: 12 });
    expect(alertSvg).toContain('lucide-shieldalert');

    const checkSvg = renderIcon('ShieldCheck', { size: 12 });
    expect(checkSvg).toContain('lucide-shieldcheck');
  });

  it('handles unknown icon gracefully', () => {
    // @ts-expect-error Testing invalid name fallback
    const result = renderIcon('NonExistentIcon');
    expect(result).toBe('');
  });

  it('draws every icon in the page', () => {
    document.body.innerHTML = new DOMParser().parseFromString(readFileSync('src/panel.html', 'utf8'), 'text/html').body.innerHTML;
    initIcons();
    expect([...document.querySelectorAll('i[data-lucide]')].map(i => i.getAttribute('data-lucide'))).toEqual([]);
    expect(document.querySelector('#menuItemNotes svg rect')).toBeTruthy();
  });

  describe('DOM Hydration via initIcons()', () => {
    beforeEach(() => {
      document.body.innerHTML = `
        <div id="container">
          <i data-lucide="settings" id="iconSettings"></i>
          <span data-lucide="check" id="iconCheck"></span>
        </div>
      `;
    });

    it('transforms [data-lucide] placeholders into SVG elements', () => {
      initIcons(document.getElementById('container') || undefined);

      const settingsSvg = document.querySelector('#container svg.lucide-settings');
      expect(settingsSvg).not.toBeNull();
      expect(settingsSvg?.getAttribute('viewBox')).toBe('0 0 24 24');

      const checkSvg = document.querySelector('#container svg.lucide-check');
      expect(checkSvg).not.toBeNull();
    });
  });
});
