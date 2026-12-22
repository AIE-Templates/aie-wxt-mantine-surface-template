import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { Z_INDEX } from './index';

/**
 * Z_INDEX requires two specific constraints that type checkers won't catch:
 *  1. lightningcss (used by Tailwind v4) serializes custom-property
 *     values to 32-bit floats (6 significant digits). Values needing >6
 *     significant digits will collapse, causing z-index layers to merge.
 *  2. The values are manually mirrored into global.css as `--__PREFIX__-z-*`. Any
 *     drift between the two files will cause silent visual bugs.
 * These tests ensure both constraints are maintained.
 */

const LAYER_ORDER: (keyof typeof Z_INDEX)[] = ['floatUi', 'mainUi', 'modal', 'popover', 'notification', 'max'];

describe('Z_INDEX', () => {
  it('every value is expressible in <=6 significant digits (lightningcss safe)', () => {
    for (const [key, value] of Object.entries(Z_INDEX)) {
      // Round-trip through 6-sig-figure precision: unchanged ⇒ safe.
      expect(Number(value.toPrecision(6)), `${key}=${value} loses precision at 6 sig figs`).toBe(value);
    }
  });

  it('layers are strictly ascending in documented stacking order', () => {
    for (let i = 1; i < LAYER_ORDER.length; i++) {
      const lower = Z_INDEX[LAYER_ORDER[i - 1]!];
      const higher = Z_INDEX[LAYER_ORDER[i]!];
      expect(higher, `${LAYER_ORDER[i]} must sit above ${LAYER_ORDER[i - 1]}`).toBeGreaterThan(lower);
    }
  });

  it('is mirrored exactly by the z-index variables in global.css', () => {
    // cwd is the project root under vitest — env-agnostic (happy-dom rewrites import.meta.url).
    const css = readFileSync(join(process.cwd(), 'src/react-app/styles/global.css'), 'utf8');
    const declared = [...css.matchAll(/--__PREFIX__-z-([\w-]+):\s*(\d+);/g)].map(([, name, value]) => [
      name,
      Number(value),
    ]);
    const expected = Object.entries(Z_INDEX).map(([key, value]) => [
      key.replace(/[A-Z]/g, (letter) => '-' + letter.toLowerCase()),
      value,
    ]);
    expect(Object.fromEntries(declared)).toEqual(Object.fromEntries(expected));
  });
});
