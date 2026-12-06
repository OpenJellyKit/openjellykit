import { describe, expect, it } from 'vitest';
import { DURATION } from '@/lib/motion-flip';
import { centredScroll, edgeMask, STRIP_SETTLE_MS } from './category-strip';

describe('STRIP_SETTLE_MS', () => {
  it('is the page cross-fade and a breath', () => {
    expect(STRIP_SETTLE_MS).toBe(DURATION.short + 40);
  });
});

describe('centredScroll', () => {
  const strip = { left: 0, width: 390, scrollLeft: 0, scrollWidth: 1400 };

  it('brings a chip far to the right into the middle', () => {
    // A chip at x 956 (as on /files/ at 390 px) with its centre at 1000.
    expect(centredScroll(strip, { left: 956, width: 88 })).toBe(1000 - 195);
  });

  it('accounts for what is already scrolled and where the strip starts', () => {
    const scrolled = { left: 10, width: 390, scrollLeft: 300, scrollWidth: 1400 };
    // Chip centre at viewport 405 is content position 300 + 405 - 10 = 695.
    expect(centredScroll(scrolled, { left: 380, width: 50 })).toBe(695 - 195);
  });

  it('never scrolls before the start or past the end', () => {
    expect(centredScroll(strip, { left: 20, width: 60 })).toBe(0);
    expect(centredScroll(strip, { left: 1350, width: 40 })).toBe(1400 - 390);
  });

  it('leaves a strip that fits alone', () => {
    const fits = { left: 0, width: 1200, scrollLeft: 0, scrollWidth: 1200 };
    expect(centredScroll(fits, { left: 900, width: 80 })).toBe(0);
  });
});

describe('edgeMask', () => {
  it('fades only the edges that have more beyond them', () => {
    expect(edgeMask({ start: false, end: false })).toBeUndefined();
    expect(edgeMask({ start: false, end: true })).toBe(
      'linear-gradient(to right, #000, #000 calc(100% - 24px), transparent)',
    );
    expect(edgeMask({ start: true, end: false })).toBe(
      'linear-gradient(to right, transparent, #000 24px, #000)',
    );
    expect(edgeMask({ start: true, end: true })).toBe(
      'linear-gradient(to right, transparent, #000 24px, #000 calc(100% - 24px), transparent)',
    );
  });
});
