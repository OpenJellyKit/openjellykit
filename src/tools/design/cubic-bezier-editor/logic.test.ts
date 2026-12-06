import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  KEYWORDS,
  STARTS,
  clampPoint,
  cubicBezier,
  keywordFor,
  leavesBand,
  parseTimingFunction,
  progressAt,
  snippets,
} from './logic';
import { s } from './strings';

function message(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(ToolError);
    return (error as Error).message;
  }
  throw new Error('expected a ToolError');
}

describe('cubicBezier', () => {
  it('writes the CSS function with trimmed decimals', () => {
    expect(cubicBezier({ x1: 0.65, y1: 0, x2: 0.35, y2: 1 })).toBe(
      'cubic-bezier(0.65, 0, 0.35, 1)',
    );
    expect(cubicBezier({ x1: 1 / 3, y1: -0.0001, x2: 0.5, y2: 1.25 })).toBe(
      'cubic-bezier(0.333, 0, 0.5, 1.25)',
    );
  });
});

describe('progressAt', () => {
  it('is the identity for linear', () => {
    for (const t of [0, 0.1, 0.37, 0.5, 0.99, 1]) {
      expect(progressAt(KEYWORDS.linear!, t)).toBeCloseTo(t, 6);
    }
  });

  it('matches the known value of ease at the half-way point', () => {
    // ease is cubic-bezier(0.25, 0.1, 0.25, 1); its value at 0.5 is 0.8024 to four places.
    expect(progressAt(KEYWORDS.ease!, 0.5)).toBeCloseTo(0.8024, 4);
  });

  it('gives symmetric curves symmetric answers', () => {
    expect(progressAt(KEYWORDS['ease-in-out']!, 0.5)).toBeCloseTo(0.5, 6);
    for (const t of [0.1, 0.3, 0.7]) {
      const easeIn = progressAt(KEYWORDS['ease-in']!, t);
      const easeOut = progressAt(KEYWORDS['ease-out']!, 1 - t);
      expect(easeIn + easeOut).toBeCloseTo(1, 6);
    }
  });

  it('clamps time outside 0 to 1 and handles flat x curves', () => {
    expect(progressAt(KEYWORDS.ease!, -2)).toBe(0);
    expect(progressAt(KEYWORDS.ease!, 7)).toBe(1);
    const flat = { x1: 1, y1: 0, x2: 1, y2: 1 };
    const value = progressAt(flat, 0.999);
    expect(Number.isFinite(value)).toBe(true);
  });

  it('overshoots past 1 for a curve with y1 above 1', () => {
    const peak = Math.max(
      ...Array.from({ length: 99 }, (_, i) => progressAt(STARTS.overshoot!, (i + 1) / 100)),
    );
    expect(peak).toBeGreaterThan(1);
  });
});

describe('parseTimingFunction', () => {
  it('reads every keyword in any case', () => {
    expect(parseTimingFunction('ease-in-out')).toEqual(KEYWORDS['ease-in-out']);
    expect(parseTimingFunction('  LINEAR ')).toEqual(KEYWORDS.linear);
  });

  it('reads cubic-bezier with spacing, exponents and a declaration around it', () => {
    expect(parseTimingFunction('cubic-bezier(.1,-0.5 , 1e-1, 1.5)')).toEqual({
      x1: 0.1,
      y1: -0.5,
      x2: 0.1,
      y2: 1.5,
    });
    expect(parseTimingFunction('animation-timing-function: cubic-bezier(0.2, 0, 0, 1);')).toEqual({
      x1: 0.2,
      y1: 0,
      x2: 0,
      y2: 1,
    });
  });

  it('rejects x outside 0 to 1, y outside -1 to 2 and anything else', () => {
    expect(message(() => parseTimingFunction('cubic-bezier(1.2, 0, 0, 1)'))).toBe(s.xOutOfRange);
    expect(message(() => parseTimingFunction('cubic-bezier(0, 3, 0, 1)'))).toBe(s.yOutOfRange);
    expect(message(() => parseTimingFunction('steps(4)'))).toBe(s.notATimingFunction);
    expect(message(() => parseTimingFunction(''))).toBe(s.notATimingFunction);
    expect(message(() => parseTimingFunction('__proto__'))).toBe(s.notATimingFunction);
    expect(message(() => parseTimingFunction('cubic-bezier(0, 0, 1)'))).toBe(s.notATimingFunction);
    expect(message(() => parseTimingFunction('ease‑in 🎢'))).toBe(s.notATimingFunction);
  });

  it('is not slow on long hostile input', () => {
    const started = performance.now();
    expect(() => parseTimingFunction(`cubic-bezier(${'1'.repeat(100_000)}`)).toThrow(ToolError);
    expect(performance.now() - started).toBeLessThan(500);
  });

  it('round-trips what cubicBezier writes', () => {
    for (const curve of Object.values(STARTS)) {
      expect(parseTimingFunction(cubicBezier(curve))).toEqual(curve);
    }
  });
});

describe('helpers', () => {
  it('clamps dragged points to the allowed box on a 0.01 grid', () => {
    expect(clampPoint(-0.3, 5)).toEqual({ x: 0, y: 2 });
    expect(clampPoint(1.7, -4)).toEqual({ x: 1, y: -1 });
    expect(clampPoint(0.123, 0.456)).toEqual({ x: 0.12, y: 0.46 });
    expect(clampPoint(Number.NaN, Number.POSITIVE_INFINITY)).toEqual({ x: 0, y: 0 });
  });

  it('names a curve that is a keyword, and only then', () => {
    expect(keywordFor({ x1: 0.25, y1: 0.1, x2: 0.25, y2: 1 })).toBe('ease');
    expect(keywordFor({ x1: 0.26, y1: 0.1, x2: 0.25, y2: 1 })).toBeNull();
  });

  it('tells when the motion leaves its band', () => {
    expect(leavesBand(KEYWORDS.ease!)).toBe(false);
    expect(leavesBand(STARTS.anticipate!)).toBe(true);
  });

  it('builds the copyable snippets', () => {
    const out = snippets(KEYWORDS.ease!, 412.6);
    expect(out.timing).toBe('cubic-bezier(0.25, 0.1, 0.25, 1)');
    expect(out.transition).toBe('transition: transform 413ms cubic-bezier(0.25, 0.1, 0.25, 1);');
    expect(out.animation).toContain('animation-duration: 413ms;');
  });
});
