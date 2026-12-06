import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import {
  analyseRegression,
  coefficientText,
  equationText,
  evaluate,
  fitPolynomial,
  MAX_POINTS,
  niceTicks,
  parseData,
  plotModel,
  PLOT_POINTS,
  predict,
  regressionReadout,
  RESIDUAL_ROWS,
  type Point,
} from './logic';
import { fields, type RegressionInputs } from './options';
import { s } from './strings';

const points = (pairs: [number, number][]): Point[] =>
  pairs.map(([x, y], i) => ({ x, y, line: i + 1 }));

const inputs = (overrides: Partial<RegressionInputs>): RegressionInputs => ({
  ...defaultValues(fields),
  ...overrides,
});

const lines = (pairs: [number, number][]) => pairs.map(([x, y]) => `${x}, ${y}`).join('\n');

// Anscombe's quartet, set I (Anscombe 1973). Published fit: y = 3.00 + 0.500x, r = 0.816.
const ANSCOMBE_X = [10, 8, 13, 9, 11, 14, 6, 4, 12, 7, 5];
const ANSCOMBE_Y = [8.04, 6.95, 7.58, 8.81, 8.33, 9.96, 7.24, 4.26, 10.84, 4.82, 5.68];
const ANSCOMBE = points(ANSCOMBE_X.map((x, i) => [x, ANSCOMBE_Y[i] ?? 0]));

// NIST StRD Wampler1 and Wampler2: x = 0…20, exact polynomials of degree 5 with certified
// coefficients 1, 1, 1, 1, 1, 1 and 1, 0.1, 0.01, 0.001, 0.0001, 0.00001.
const WAMPLER_X = Array.from({ length: 21 }, (_, i) => i);
const wampler = (ratio: number) =>
  points(
    WAMPLER_X.map((x) => [
      x,
      [0, 1, 2, 3, 4, 5].reduce((sum, power) => sum + ratio ** power * x ** power, 0),
    ]),
  );

describe('fitPolynomial', () => {
  it('reproduces the published straight line for Anscombe’s set I', () => {
    const fit = fitPolynomial(ANSCOMBE, 1);
    // Sxy = 55.01 and Sxx = 110 by hand, so the slope is 0.500090909… and the intercept 3.000090909…
    expect(fit.coefficients[1]).toBeCloseTo(55.01 / 110, 12);
    expect(fit.coefficients[0]).toBeCloseTo(82.51 / 11 - (55.01 / 110) * 9, 12);
    expect(fit.rSquared).toBeCloseTo(0.666542, 6);
    expect(fit.n).toBe(11);
    // The residuals of a least-squares line with an intercept sum to zero.
    expect(fit.residuals.reduce((a, b) => a + b, 0)).toBeCloseTo(0, 12);
    expect(fit.standardError).toBeCloseTo(1.236603, 6);
  });

  it('recovers the certified coefficients of NIST Wampler1 and Wampler2', () => {
    const one = fitPolynomial(wampler(1), 5);
    one.coefficients.forEach((value) => expect(value).toBeCloseTo(1, 6));
    expect(one.rSquared).toBe(1);
    const two = fitPolynomial(wampler(0.1), 5);
    [1, 0.1, 0.01, 0.001, 0.0001, 0.00001].forEach((expected, power) =>
      expect(two.coefficients[power]).toBeCloseTo(expected, 10),
    );
    expect(two.standardError).toBeLessThan(1e-10);
  });

  it('fits an exact quadratic and a line through the origin', () => {
    const quadratic = fitPolynomial(
      points([
        [0, 2],
        [1, 0],
        [2, 0],
        [3, 2],
        [4, 6],
      ]),
      2,
    );
    expect(quadratic.coefficients.map((c) => Number(c.toFixed(10)))).toEqual([2, -3, 1]);
    const line = fitPolynomial(
      points([
        [1, 2],
        [2, 4],
        [3, 6],
      ]),
      1,
    );
    expect(line.coefficients.map((c) => Number(c.toFixed(12)))).toEqual([0, 2]);
    expect(line.rSquared).toBe(1);
    expect(line.standardError).toBeCloseTo(0, 12);
    expect(predict(line, 10)).toBeCloseTo(20, 12);
  });

  it('keeps its precision far from zero, and says when the expanded form does not', () => {
    const offset = points(Array.from({ length: 10 }, (_, i) => [1e9 + i, 3 * (1e9 + i) + 7]));
    const fit = fitPolynomial(offset, 1);
    expect(fit.coefficients[1]).toBeCloseTo(3, 9);
    expect(predict(fit, 1e9 + 20)).toBeCloseTo(3e9 + 67, 3);
    const years = points(Array.from({ length: 21 }, (_, i) => [2000 + i, Math.sin(i / 3) * 10]));
    const wiggly = fitPolynomial(years, 6);
    expect(wiggly.stable).toBe(false);
    // The centred form still reproduces its own fitted values.
    wiggly.fitted.forEach((value, i) =>
      expect(value).toBeCloseTo(predict(wiggly, years[i]?.x ?? 0), 9),
    );
  });

  it('handles repeated x values when there are enough different ones', () => {
    const fit = fitPolynomial(
      points([
        [1, 1],
        [1, 3],
        [2, 5],
        [2, 7],
      ]),
      1,
    );
    expect(fit.coefficients.map((c) => Number(c.toFixed(12)))).toEqual([-2, 4]);
  });

  it('refuses too few different x values, naming the numbers', () => {
    expect(() =>
      fitPolynomial(
        points([
          [5, 1],
          [5, 2],
        ]),
        1,
      ),
    ).toThrow(s.needDistinct(1, 2, 1));
    expect(() =>
      fitPolynomial(
        points([
          [1, 1],
          [2, 2],
          [3, 3],
          [3, 4],
        ]),
        3,
      ),
    ).toThrow(s.needDistinct(3, 4, 3));
  });

  it('refuses x values bunched too tightly for the degree', () => {
    const bunched = points([
      [0, 1],
      [1e-12, 2],
      [2e-12, 3],
      [1, 4],
      [3e-12, 5],
    ]);
    expect(() => fitPolynomial(bunched, 4)).toThrow(s.illConditioned);
  });

  it('refuses values whose differences overflow', () => {
    expect(() =>
      fitPolynomial(
        points([
          [1.7e308, 1],
          [1.6e308, 2],
        ]),
        1,
      ),
    ).toThrow(s.rangeTooLarge);
  });

  it('copes with huge and tiny magnitudes that do not overflow', () => {
    const big = fitPolynomial(
      points([
        [1e200, 1e250],
        [2e200, 2e250],
        [3e200, 3e250],
      ]),
      1,
    );
    expect(big.coefficients[1]).toBeCloseTo(1e50, -40);
    expect(big.rSquared).toBeCloseTo(1, 12);
    const tiny = fitPolynomial(
      points([
        [1e-200, 2e-300],
        [2e-200, 4e-300],
        [3e-200, 6e-300],
      ]),
      1,
    );
    expect((tiny.coefficients[1] ?? 0) / 2e-100).toBeCloseTo(1, 10);
  });

  it('leaves R² undefined when every y is the same', () => {
    const flat = fitPolynomial(
      points([
        [1, 4],
        [2, 4],
        [3, 4],
      ]),
      1,
    );
    expect(flat.rSquared).toBeNull();
    expect(flat.coefficients.map((c) => Number(c.toFixed(12)))).toEqual([4, 0]);
  });
});

describe('parseData', () => {
  it('reads commas, tabs, semicolons and spaces, with a header naming the axes', () => {
    expect(parseData('Höhe (cm), Gewicht 🐘\n1, 2\n\n# a comment\n3\t4\n5;6\n7   8')).toEqual({
      xLabel: 'Höhe (cm)',
      yLabel: 'Gewicht 🐘',
      points: [
        { x: 1, y: 2, line: 2 },
        { x: 3, y: 4, line: 5 },
        { x: 5, y: 6, line: 6 },
        { x: 7, y: 8, line: 7 },
      ],
    });
  });

  it('reads signs, exponents and the Unicode minus', () => {
    expect(parseData('−1.5, +2e3\n.5 -0.25').points).toEqual([
      { x: -1.5, y: 2000, line: 1 },
      { x: 0.5, y: -0.25, line: 2 },
    ]);
  });

  it('returns nothing for empty or blank input', () => {
    expect(parseData('').points).toEqual([]);
    expect(parseData(' \n\t\n').points).toEqual([]);
  });

  it('names the line and the token it cannot read', () => {
    expect(() => parseData('1, 2\n3, abc')).toThrow(s.notANumber(2, 'abc'));
    expect(() => parseData('1, 2\n0x10, 3')).toThrow(s.notANumber(2, '0x10'));
    expect(() => parseData('1, 2, 3')).toThrow(s.needPair(1, 3));
    expect(() => parseData('x, y\n4')).toThrow(s.needPair(2, 1));
    expect(() => parseData('1, 1e400')).toThrow(s.notFinite(1, '1e400'));
    expect(() => parseData('a, b\nc, d')).toThrow(s.notANumber(2, 'c'));
  });

  it('takes up to the maximum number of points and no more', () => {
    const many = Array.from({ length: MAX_POINTS }, (_, i) => `${i}, ${i * 2}`).join('\n');
    expect(parseData(many).points).toHaveLength(MAX_POINTS);
    expect(() => parseData(`${many}\n1, 1`)).toThrow(s.tooMany('10,000'));
  });
});

describe('equations', () => {
  it('writes terms highest power first with true minus signs', () => {
    expect(equationText([3, -1.2, 2.5])).toBe('y = 2.5x² − 1.2x + 3');
    expect(equationText([0, 1])).toBe('y = x');
    expect(equationText([-3, -1])).toBe('y = −x − 3');
    expect(equationText([0, 0])).toBe('y = 0');
    expect(equationText([1, 0, 0, 0, 0, 0, 2])).toBe('y = 2x⁶ + 1');
  });

  it('rounds coefficients to six significant digits, in scientific notation at the extremes', () => {
    expect(coefficientText(0.1 + 0.2)).toBe('0.3');
    expect(coefficientText(-1234567)).toBe('−1.23457e+6');
    expect(coefficientText(0.0000123456789)).toBe('1.23457e−5');
  });

  it('evaluates expanded coefficients by Horner’s rule', () => {
    expect(evaluate([2, -3, 1], 5)).toBe(12);
    expect(evaluate([], 5)).toBe(0);
  });
});

describe('the readout', () => {
  it('explains the sample data by default', () => {
    const readout = regressionReadout(inputs({}));
    expect(readout.summary?.tone).toBe('ok');
    expect(readout.summary?.text).toMatch(/^y = 4\.\d+x \+ 4\d\.\d+, with R² = 0\.9\d+\.$/);
  });

  it('gives Anscombe’s line, r and a prediction with an extrapolation warning', () => {
    const readout = regressionReadout(
      inputs({ data: lines(ANSCOMBE.map((p) => [p.x, p.y])), predictAt: '20' }),
    );
    expect(readout.summary?.text).toBe(s.summary('y = 0.500091x + 3.00009', '0.6665424595'));
    const text = JSON.stringify(readout);
    expect(text).toContain(s.correlation);
    expect(text).toContain('0.8164205163');
    expect(text).toContain(s.predicted('20'));
    expect(text).toContain('13.0019090909');
    expect(text).toContain(s.extrapolating('4', '14'));
  });

  it('does not warn for a prediction inside the data', () => {
    const readout = regressionReadout(
      inputs({ data: lines(ANSCOMBE.map((p) => [p.x, p.y])), predictAt: '7.5' }),
    );
    expect(JSON.stringify(readout)).not.toContain(s.extrapolating('4', '14'));
  });

  it('refuses a prediction that is not a number', () => {
    expect(() => regressionReadout(inputs({ data: '1,1\n2,2', predictAt: 'soon' }))).toThrow(
      s.badPrediction('soon'),
    );
  });

  it('says when a curve passes through every point exactly', () => {
    const readout = regressionReadout(inputs({ data: '1,1\n2,4\n3,9', degree: '2' }));
    expect(JSON.stringify(readout)).toContain(s.exactFit(3));
    const stats = readout.sections[0];
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => stat.value)).toEqual([
      '1',
      s.notDefined,
      s.notDefined,
      '3',
    ]);
  });

  it('asks for data when there is too little', () => {
    expect(regressionReadout(inputs({ data: '' })).summary?.text).toBe(s.enterData);
    expect(regressionReadout(inputs({ data: '1, 2' })).summary?.text).toBe(s.enterData);
  });

  it('shows the centred equation and a warning when the expanded one is imprecise', () => {
    const data = lines(Array.from({ length: 21 }, (_, i) => [2000 + i, Math.sin(i / 3) * 10]));
    const readout = regressionReadout(inputs({ data, degree: '6' }));
    const text = JSON.stringify(readout);
    expect(text).toContain(s.unstable);
    expect(text).toContain(s.centred('2,010'));
    expect(text).toContain('(x − 2010)⁶');
  });

  it('lists residuals, capped, with a note', () => {
    const data = lines(Array.from({ length: 600 }, (_, i) => [i, 2 * i + (i % 3)]));
    const { residuals } = analyseRegression(inputs({ data }));
    const table = residuals?.sections[0];
    expect(table?.kind === 'table' && table.rows).toHaveLength(RESIDUAL_ROWS);
    expect(residuals?.sections[1]).toEqual({
      kind: 'note',
      tone: 'info',
      text: s.moreResiduals(RESIDUAL_ROWS, 600),
    });
  });
});

describe('the plot', () => {
  it('chooses round ticks', () => {
    expect(niceTicks(0, 10)).toEqual([0, 2, 4, 6, 8, 10]);
    expect(niceTicks(-0.3, 0.3)).toEqual([-0.2, 0, 0.2]);
    expect(niceTicks(-0.3, 0.3, 10)).toEqual([-0.3, -0.2, -0.1, 0, 0.1, 0.2, 0.3]);
    expect(niceTicks(5, 5)).toEqual([5]);
  });

  it('places every point inside the frame and describes itself in words', () => {
    const dataset = { points: ANSCOMBE, xLabel: 'Dose', yLabel: 'Response' };
    const model = plotModel(dataset, fitPolynomial(ANSCOMBE, 1));
    expect(model.points).toHaveLength(11);
    for (const point of model.points) {
      expect(point.cx).toBeGreaterThan(64);
      expect(point.cx).toBeLessThan(624);
    }
    expect(model.curve.startsWith('M')).toBe(true);
    expect(model.alt).toBe(s.plotAlt(11, 'y = 0.500091x + 3.00009', '4', '14'));
    expect(model.xLabel).toBe('Dose');
    expect(model.thinned).toBeNull();
  });

  it('thins a large data set evenly', () => {
    const many = points(Array.from({ length: 5000 }, (_, i) => [i, i % 17]));
    const model = plotModel({ points: many, xLabel: null, yLabel: null }, fitPolynomial(many, 1));
    expect(model.points).toHaveLength(PLOT_POINTS);
    expect(model.thinned).toBe(5000);
    expect(model.xLabel).toBe('x');
  });
});

describe('known answers worked out by hand', () => {
  it('fits a line with residuals, R², adjusted R², r and the standard error', () => {
    // x̄ = 1.5, ȳ = 2.25, Sxy = 4.5, Sxx = 5: y = 0.9x + 0.9. SSE = 0.7, SST = 4.75, n − p = 2.
    const fit = fitPolynomial(
      points([
        [0, 1],
        [1, 2],
        [2, 2],
        [3, 4],
      ]),
      1,
    );
    expect(fit.coefficients[0]).toBeCloseTo(0.9, 12);
    expect(fit.coefficients[1]).toBeCloseTo(0.9, 12);
    fit.residuals.forEach((r, i) => expect(r).toBeCloseTo([0.1, 0.2, -0.7, 0.4][i] ?? 0, 12));
    expect(fit.rSquared).toBeCloseTo(1 - 0.7 / 4.75, 12);
    expect(fit.adjustedRSquared).toBeCloseTo(1 - ((0.7 / 4.75) * 3) / 2, 12);
    expect(fit.standardError).toBeCloseTo(Math.sqrt(0.35), 12);
    const readout = JSON.stringify(
      regressionReadout(inputs({ data: '0 1\n1 2\n2 2\n3 4', degree: '1' })),
    );
    expect(readout).toContain(s.correlation);
    expect(readout).toContain('0.92338'); // r = √(1 − 0.7 / 4.75)
  });

  it('fits a least-squares quadratic that does not pass through the points', () => {
    // Σx = Σx³ = 0, Σx² = 10, Σx⁴ = 34, Σy = 14, Σxy = 5, Σx²y = 43: b = 1/2, c = 15/14,
    // a = 2.8 − 2c. SSE = 8/35, SST = 18.8, n − p = 2.
    const fit = fitPolynomial(
      points([
        [-2, 4],
        [-1, 1],
        [0, 1],
        [1, 2],
        [2, 6],
      ]),
      2,
    );
    expect(fit.coefficients[0]).toBeCloseTo(2.8 - 30 / 14, 12);
    expect(fit.coefficients[1]).toBeCloseTo(0.5, 12);
    expect(fit.coefficients[2]).toBeCloseTo(15 / 14, 12);
    expect(fit.rSquared).toBeCloseTo(1 - 8 / 35 / 18.8, 12);
    expect(fit.adjustedRSquared).toBeCloseTo(1 - (8 / 35 / 18.8) * 2, 12);
    expect(fit.standardError).toBeCloseTo(Math.sqrt(4 / 35), 12);
  });

  it('counts each of several points at one x, and can give a negative adjusted R²', () => {
    // Fitted 2, 2, 3, 3; SSE = 4, SST = 5, R² = 0.2, adjusted 1 − 0.8 · 3 / 2 = −0.2.
    const fit = fitPolynomial(
      points([
        [1, 1],
        [1, 3],
        [2, 2],
        [2, 4],
      ]),
      1,
    );
    expect(fit.coefficients[0]).toBeCloseTo(1, 12);
    expect(fit.coefficients[1]).toBeCloseTo(1, 12);
    expect(fit.rSquared).toBeCloseTo(0.2, 12);
    expect(fit.adjustedRSquared).toBeCloseTo(-0.2, 12);
    expect(fit.standardError).toBeCloseTo(Math.SQRT2, 12);
  });

  it('handles a perfect fit, two points, one point and a vertical line', () => {
    const perfect = fitPolynomial(
      points([
        [1, 1],
        [2, 4],
        [3, 7],
        [4, 10],
        [5, 13],
      ]),
      1,
    );
    expect(perfect.rSquared).toBe(1);
    expect(perfect.adjustedRSquared).toBe(1);
    expect(perfect.standardError).toBeLessThan(1e-14);
    const two = fitPolynomial(
      points([
        [0, 1],
        [2, 5],
      ]),
      1,
    );
    expect(two.coefficients[1]).toBeCloseTo(2, 14);
    expect(two.rSquared).toBe(1);
    expect(two.adjustedRSquared).toBeNull();
    expect(two.standardError).toBeNull();
    expect(regressionReadout(inputs({ data: '3, 4' })).summary?.text).toBe(s.enterData);
    expect(() =>
      fitPolynomial(
        points([
          [3, 1],
          [3, 2],
          [3, 5],
        ]),
        1,
      ),
    ).toThrow(s.needDistinct(1, 2, 1));
  });

  it('fits the largest data set it takes, at the highest degree, at once', () => {
    const data = Array.from({ length: MAX_POINTS }, (_, i) => {
      const x = i / 100;
      return `${x}, ${1 + x - 0.5 * x ** 2 + 0.01 * x ** 3 + Math.sin(i)}`;
    }).join('\n');
    const result = analyseRegression(inputs({ data, degree: '6' }));
    expect(result.readout.summary?.tone).toBe('ok');
    expect(result.plot?.points).toHaveLength(PLOT_POINTS);
  });
});

describe('reading pasted numbers, without guessing', () => {
  it('refuses decimal commas and thousands separators, naming what it read', () => {
    expect(() => parseData('0, 0\n1,5\t2,5')).toThrow(s.notANumber(2, '1,5'));
    expect(() => parseData('0, 0\n1,5;2,5')).toThrow(s.notANumber(2, '1,5'));
    expect(() => parseData('0, 0\n1,000\t5')).toThrow(s.notANumber(2, '1,000'));
    expect(() => parseData('0, 0\n1,000, 5')).toThrow(s.needPair(2, 3));
    expect(() => parseData('0, 0\n1.5 2,5')).toThrow(s.notANumber(2, '1.5 2'));
    // A first line that is not two numbers is a header, so decimal commas there fail one line on.
    expect(() => parseData('1,5\t2,5\n3,5\t4,5')).toThrow(s.notANumber(2, '3,5'));
  });

  it('reads scientific notation, Windows line ends and a header after blank lines', () => {
    expect(parseData('\r\n\r\nTime;Speed\r\n1E3;2.5e-2\r\n-4.0E+2;0\r\n').points).toEqual([
      { x: 1000, y: 0.025, line: 4 },
      { x: -400, y: 0, line: 5 },
    ]);
  });

  it('refuses an empty cell between two values instead of closing the gap', () => {
    expect(() => parseData('1,,2')).toThrow(s.emptyCell(1));
    expect(() => parseData('1\t\t2')).toThrow(s.emptyCell(1));
    expect(() => parseData('1;;2')).toThrow(s.emptyCell(1));
    expect(() => parseData('0, 0\n1, ,2')).toThrow(s.emptyCell(2));
    expect(() => parseData(',1,2')).toThrow(s.emptyCell(1));
    expect(() => parseData('0;0\n;1;2')).toThrow(s.emptyCell(2));
    // Empty cells after the pair, as a spreadsheet's extra columns give, are ignored.
    expect(parseData('1,2,,\n3\t4\t').points).toEqual([
      { x: 1, y: 2, line: 1 },
      { x: 3, y: 4, line: 2 },
    ]);
  });

  it('refuses an empty first cell when tab is the separator', () => {
    // Three spreadsheet columns, the first empty: the 1 is not x.
    expect(() => parseData('\t1\t2')).toThrow(s.emptyCell(1));
    expect(() => parseData('0\t0\n  \t1\t2')).toThrow(s.emptyCell(2));
    expect(() => parseData('x\ty\n\t1\t2')).toThrow(s.emptyCell(2));
  });

  it('skips a row of empty cells as it skips a blank line', () => {
    expect(parseData('0,0\n,,\n1,2').points).toEqual([
      { x: 0, y: 0, line: 1 },
      { x: 1, y: 2, line: 3 },
    ]);
    expect(parseData(', ,\nSpeed;Time\n;;\n1;2')).toEqual({
      xLabel: 'Speed',
      yLabel: 'Time',
      points: [{ x: 1, y: 2, line: 4 }],
    });
  });

  it('takes a first line as a header only when both its cells name something', () => {
    // An empty x cell is a missing value, not a column name: the point must not vanish.
    expect(() => parseData(',5\n1,2\n3,4')).toThrow(s.emptyCell(1));
    expect(() => parseData(';5\n1;2\n3;4')).toThrow(s.emptyCell(1));
    // Nor does one name beside an empty cell make a header.
    expect(() => parseData(',Speed\n1,2\n3,4')).toThrow(s.emptyCell(1));
  });

  it('holds more points than it takes, even at full double precision, so a paste is never cut', () => {
    // Seventeen significant digits and an exponent, as a program writes a double, with CRLF. The
    // text box stops a paste at its length without a word: one point past the maximum must still
    // fit, so that a longer paste is refused for its count rather than silently shortened.
    const line = '-1.2345678901234567e-123, -9.8765432109876543e+123';
    const data = Array.from({ length: MAX_POINTS + 1 }, () => line).join('\r\n');
    const max = fields.data.maxLength ?? Infinity;
    expect(data.length).toBeLessThanOrEqual(max);
    expect(() => parseData(`${data}\r\n${data}`.slice(0, max))).toThrow(s.tooMany('10,000'));
  });
});
