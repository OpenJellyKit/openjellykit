import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  accuracy,
  applyChain,
  brightness,
  chainCss,
  contrast,
  deltaE,
  filterReadout,
  hueRotate,
  invert,
  oklab,
  saturate,
  sepia,
  filterDeclaration,
  solveColor,
  solveFilter,
  verdict,
  type Rgb,
} from './logic';
import { s } from './strings';

function hexToRgb(hex: string): Rgb {
  const n = Number.parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function close(actual: Rgb, expected: Rgb) {
  actual.forEach((value, i) => expect(value).toBeCloseTo(expected[i] ?? NaN, 6));
}

describe('filter functions (Filter Effects specification)', () => {
  it('invert flips each channel by the amount', () => {
    close(invert([0, 0, 0], 1), [1, 1, 1]);
    close(invert([0.2, 0.4, 1], 0.5), [0.5, 0.5, 0.5]);
    close(invert([0.2, 0.4, 1], 0), [0.2, 0.4, 1]);
  });

  it('sepia at full strength turns white warm, and clamps', () => {
    // Rows of the full sepia matrix sum to 1.351, 1.203 and 0.937.
    close(sepia([1, 1, 1], 1), [1, 1, 0.937]);
    close(sepia([0.3, 0.6, 0.9], 0), [0.3, 0.6, 0.9]);
  });

  it('saturate 1 changes nothing and 0 gives the luminance gray', () => {
    close(saturate([0.9, 0.2, 0.4], 1), [0.9, 0.2, 0.4]);
    const gray = 0.213 * 0.9 + 0.715 * 0.2 + 0.072 * 0.4;
    close(saturate([0.9, 0.2, 0.4], 0), [gray, gray, gray]);
  });

  it('hue-rotate by 180° turns red into a dark cyan; by 0 or 360 changes nothing', () => {
    close(hueRotate([1, 0, 0], 180), [0, 0.426, 0.426]);
    close(hueRotate([0.3, 0.5, 0.7], 0), [0.3, 0.5, 0.7]);
    close(hueRotate([0.3, 0.5, 0.7], 360), [0.3, 0.5, 0.7]);
  });

  it('brightness scales and contrast pivots on the middle', () => {
    close(brightness([0.4, 0.8, 1], 0.5), [0.2, 0.4, 0.5]);
    close(brightness([0.4, 0.8, 1], 2), [0.8, 1, 1]);
    close(contrast([0.2, 0.5, 0.9], 0), [0.5, 0.5, 0.5]);
    close(contrast([0.2, 0.5, 0.9], 2), [0, 0.5, 1]);
  });

  it('applies the chain in the written order', () => {
    const chain = {
      invert: 1,
      sepia: 0,
      saturate: 1,
      hueRotate: 0,
      brightness: 0.5,
      contrast: 1,
    };
    close(applyChain([0, 0, 0], chain), [0.5, 0.5, 0.5]);
  });
});

describe('oklab and deltaE', () => {
  it('matches published OKLab values', () => {
    const [l, a, b] = oklab([1, 1, 1]);
    expect(l).toBeCloseTo(1, 4);
    expect(a).toBeCloseTo(0, 4);
    expect(b).toBeCloseTo(0, 4);
    // Pure sRGB red is about oklab(0.628 0.225 0.126).
    const red = oklab([1, 0, 0]);
    expect(red[0]).toBeCloseTo(0.628, 3);
    expect(red[1]).toBeCloseTo(0.2249, 3);
    expect(red[2]).toBeCloseTo(0.1258, 3);
  });

  it('is 0 for the same color and 100 from black to white', () => {
    expect(deltaE([0.3, 0.3, 0.3], [0.3, 0.3, 0.3])).toBe(0);
    expect(deltaE([0, 0, 0], [1, 1, 1])).toBeCloseTo(100, 3);
  });
});

describe('solveFilter', () => {
  it('finds near-exact chains for primaries, grays and brand-like colors', () => {
    const targets = [
      '#ff0000',
      '#00ff00',
      '#0000ff',
      '#ffffff',
      '#000000',
      '#808080',
      '#0b7c78',
      '#e11d48',
      '#facc15',
      '#7c3aed',
      '#1da1f2',
      '#ff9900',
    ];
    for (const hex of targets) {
      const solution = solveFilter(hexToRgb(hex));
      expect(solution.deltaE, hex).toBeLessThan(2.5);
    }
  });

  it('gets most of a broad sample of colors to within what eyes notice', () => {
    let good = 0;
    let total = 0;
    for (let r = 0; r < 256; r += 51) {
      for (let g = 0; g < 256; g += 85) {
        for (let b = 0; b < 256; b += 85) {
          total += 1;
          if (solveFilter([r / 255, g / 255, b / 255]).deltaE < 2.5) good += 1;
        }
      }
    }
    expect(good / total).toBeGreaterThan(0.9);
  });

  it('reports the difference of the chain as written, not before rounding', () => {
    const solution = solveFilter(hexToRgb('#0b7c78'));
    expect(solution.deltaE).toBeCloseTo(
      deltaE(applyChain([0, 0, 0], solution.chain), hexToRgb('#0b7c78')),
      10,
    );
  });

  it('is repeatable, and another attempt searches differently', () => {
    const target = hexToRgb('#3b82f6');
    expect(solveFilter(target, 3)).toEqual(solveFilter(target, 3));
    expect(solveFilter(target, 3).chain).not.toEqual(solveFilter(target, 4).chain);
  });

  it('is quick enough to run as the color changes', () => {
    const started = performance.now();
    for (const hex of ['#123456', '#abcdef', '#fedcba', '#654321', '#c0ffee']) {
      solveFilter(hexToRgb(hex), 2);
    }
    expect((performance.now() - started) / 5).toBeLessThan(250);
  });
});

describe('chainCss', () => {
  const chain = {
    invert: 0.42,
    sepia: 0.981,
    saturate: 21.5,
    hueRotate: 172.3,
    brightness: 0.95,
    contrast: 1.07,
  };

  it('writes the functions in order with percents and degrees', () => {
    expect(chainCss(chain, false)).toBe(
      'invert(42%) sepia(98.1%) saturate(2150%) hue-rotate(172.3deg) brightness(95%) contrast(107%)',
    );
  });

  it('starts with brightness(0) for icons that are not black', () => {
    expect(chainCss(chain, true).startsWith('brightness(0) invert(42%)')).toBe(true);
  });
});

describe('accuracy and verdict', () => {
  it('scores 100 minus the difference, never below 0', () => {
    expect(accuracy(0)).toBe(100);
    expect(accuracy(1.234)).toBe(98.8);
    expect(accuracy(150)).toBe(0);
  });

  it('grades the difference', () => {
    expect(verdict(0.5).text).toBe(s.exact);
    expect(verdict(2).text).toBe(s.veryClose);
    expect(verdict(4).tone).toBe('warn');
    expect(verdict(9).tone).toBe('danger');
  });
});

describe('solveColor and filterReadout', () => {
  it('leads with the target and the score, then the CSS', () => {
    const readout = filterReadout(solveColor('#ff0000', 1), false);
    expect(readout.summary?.text).toMatch(/^Filter for #ff0000, \d+(\.\d)?% accurate$/);
    const css = readout.sections.find((section) => section.kind === 'code');
    expect(css?.kind === 'code' && css.text).toMatch(/^filter: invert\(.*\) contrast\(.*\);$/);
  });

  it('reads any CSS color and normalises the attempt number', () => {
    const named = solveColor('rebeccapurple', 2.4);
    expect(named.target).toBe('#663399');
    expect(named).toEqual(solveColor('#663399', 2));
    expect(solveColor('#663399', Number.NaN)).toEqual(solveColor('#663399', 1));
  });

  it('reports the color the chain produces as hex', () => {
    const { produced, solution } = solveColor('#000000', 1);
    expect(produced).toMatch(/^#[0-9a-f]{6}$/);
    expect(solution.deltaE).toBeLessThan(1);
    expect(produced).toBe('#000000');
  });

  it('adds a warning only when the match is visibly off', () => {
    const found = solveColor('#0b7c78', 1);
    const notes = filterReadout(found, false).sections.filter((x) => x.kind === 'note');
    expect(notes).toHaveLength(found.solution.deltaE >= 2.5 ? 2 : 1);
    const forced = { ...found, solution: { ...found.solution, deltaE: 7 } };
    const forcedNotes = filterReadout(forced, true).sections.filter((x) => x.kind === 'note');
    expect(forcedNotes.map((x) => x.kind === 'note' && x.text)).toEqual([
      s.tryAgain,
      s.anyColorNote,
    ]);
    expect(filterReadout(forced, true).summary?.tone).toBe('danger');
  });

  it('writes the declaration with brightness(0) first when asked', () => {
    const { solution } = solveColor('#ffffff', 1);
    expect(filterDeclaration(solution, true)).toMatch(/^filter: brightness\(0\) invert\(/);
  });

  it('refuses something that is not a color', () => {
    expect(() => solveColor('not a color', 1)).toThrow(ToolError);
  });
});
