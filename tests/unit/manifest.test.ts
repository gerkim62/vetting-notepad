import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import manifest from '../../src/manifest.json';

describe('manifest', () => {
  it('runs only on View 360, and does not ask to send notifications', () => {
    expect(manifest.content_scripts.flatMap(c => c.matches)).toEqual(['https://*.view360.safaricom.co.ke/*', 'https://*.view360.safaricom.co.ke/*']);
    // Only the script that opens Home is part of the page itself.
    expect(manifest.content_scripts.map(c => ('world' in c ? `${c.world} ${c.js}` : `${c.js}`))).toEqual(['src/content/view360.ts', 'MAIN src/content/home.ts']);
    expect(manifest.permissions).not.toContain('notifications');
  });

  it('has a fixed key, so every build has the same extension ID and keeps the saved data', () => {
    const hash = createHash('sha256').update(Buffer.from(manifest.key, 'base64')).digest('hex').slice(0, 32);
    const id = [...hash].map(digit => String.fromCharCode(97 + parseInt(digit, 16))).join('');
    expect(id).toBe('flpfnhlgejdifelbedpooocigigjcbeo');
  });
});
