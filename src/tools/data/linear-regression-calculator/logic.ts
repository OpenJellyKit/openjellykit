import { formatStat, mean } from '@/engines/descriptive-stats';
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutRow, ReadoutSection } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { RegressionInputs } from './options';
import { s } from './strings';

export type { RegressionInputs };

export const MAX_POINTS = 10_000;
export const MAX_DEGREE = 6;
/** Residual rows listed before the rest are only counted. */
export const RESIDUAL_ROWS = 500;
/** Points drawn in the plot; more are thinned evenly. */
export const PLOT_POINTS = 2_000;

export type Point = { x: number; y: number; line: number };
export type Dataset = { points: Point[]; xLabel: string | null; yLabel: string | null };

const NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;

/** `line` is trimmed at its end only: a leading tab is an empty first cell, not indentation. */
function splitLine(line: string): string[] {
  const content = line.trim();
  const separator = content.includes('\t')
    ? '\t'
    : content.includes(';')
      ? ';'
      : content.includes(',')
        ? ','
        : null;
  const parts = (separator === null ? content.split(/\s+/) : line.split(separator)).map((part) =>
    part.trim(),
  );
  // Empty cells after the values (a spreadsheet's unused columns) are dropped; an empty cell
  // between them is kept, so it is reported rather than closed up into a different pair.
  while (parts.length && parts[parts.length - 1] === '') parts.pop();
  return parts;
}

function readNumber(token: string): number | null {
  const plain = token.replace(/−/g, '-');
  return NUMBER.test(plain) ? Number(plain) : null;
}

/**
 * Reads x and y pairs, one per line, separated by a tab, a semicolon, a comma or spaces. Blank
 * lines, rows of empty cells and lines starting with # are skipped. A first line of two non-empty fields that are not
 * both numbers is a header, and names the axes.
 */
export function parseData(text: string): Dataset {
  const points: Point[] = [];
  let xLabel: string | null = null;
  let yLabel: string | null = null;
  const lines = text.split(/\r\n|\r|\n/);
  for (let index = 0; index < lines.length; index++) {
    const raw = (lines[index] ?? '').trimEnd();
    if (raw.trim() === '' || raw.trim().startsWith('#')) continue;
    const line = index + 1;
    const tokens = splitLine(raw);
    // Every cell empty: a blank spreadsheet row, skipped like a blank line.
    if (tokens.length === 0) continue;
    const numbers = tokens.map(readNumber);
    const isFirst = points.length === 0 && xLabel === null;
    // A header names both columns; an empty cell beside a name or a number is a missing value.
    const named = tokens.every((token) => token !== '');
    if (isFirst && named && tokens.length === 2 && numbers.some((value) => value === null)) {
      xLabel = tokens[0] ?? null;
      yLabel = tokens[1] ?? null;
      continue;
    }
    const bad = numbers.findIndex((value) => value === null);
    if (bad >= 0) {
      const token = tokens[bad] ?? '';
      throw new ToolError(token === '' ? s.emptyCell(line) : s.notANumber(line, token));
    }
    if (tokens.length !== 2) throw new ToolError(s.needPair(line, tokens.length));
    const x = numbers[0] ?? Number.NaN;
    const y = numbers[1] ?? Number.NaN;
    if (!Number.isFinite(x)) throw new ToolError(s.notFinite(line, tokens[0] ?? ''));
    if (!Number.isFinite(y)) throw new ToolError(s.notFinite(line, tokens[1] ?? ''));
    if (points.length >= MAX_POINTS) throw new ToolError(s.tooMany(formatNumber(MAX_POINTS)));
    points.push({ x, y, line });
  }
  return { points, xLabel, yLabel };
}

/* ---- Least squares ---- */

export type Centred = {
  xMean: number;
  xScale: number;
  yMean: number;
  yScale: number;
  /** Coefficients of 1, t, t², … where t = (x − xMean) / xScale, for (y − yMean) / yScale. */
  b: number[];
};

export type Fit = {
  degree: number;
  n: number;
  /** Coefficients of 1, x, x², … in that order. */
  coefficients: number[];
  /** The same curve in the form every figure is computed in. */
  centred: Centred;
  fitted: number[];
  residuals: number[];
  /** Null when every y is the same. */
  rSquared: number | null;
  /** Null without more points than coefficients. */
  adjustedRSquared: number | null;
  standardError: number | null;
  /** The expanded coefficients reproduce the fitted values closely. */
  stable: boolean;
};

function centredValue(centred: Centred, t: number): number {
  let u = 0;
  for (let j = centred.b.length - 1; j >= 0; j--) u = u * t + (centred.b[j] ?? 0);
  return u;
}

/** Evaluates the fitted curve at x, in its centred form. */
export function predict(fit: Pick<Fit, 'centred'>, x: number): number {
  const { xMean, xScale, yMean, yScale } = fit.centred;
  return yMean + yScale * centredValue(fit.centred, (x - xMean) / xScale);
}

/** Evaluates coefficients of 1, x, x², … at x. */
export function evaluate(coefficients: readonly number[], x: number): number {
  let y = 0;
  for (let j = coefficients.length - 1; j >= 0; j--) y = y * x + (coefficients[j] ?? 0);
  return y;
}

/**
 * Solves min ‖Ab − u‖ by Householder QR, which works on A itself rather than on AᵀA as the
 * normal equations do, and so loses half as many digits. Returns null when a column is, to
 * working precision, a combination of the others.
 */
export function leastSquares(
  a: readonly number[][],
  u: readonly number[],
  p: number,
): number[] | null {
  const n = a.length;
  const r = a.map((row) => [...row]);
  const q = [...u];
  const diagonal: number[] = [];
  for (let k = 0; k < p; k++) {
    let norm = 0;
    for (let i = k; i < n; i++) norm = Math.hypot(norm, r[i]?.[k] ?? 0);
    const alpha = (r[k]?.[k] ?? 0) > 0 ? -norm : norm;
    const v: number[] = [];
    for (let i = k; i < n; i++) v.push((r[i]?.[k] ?? 0) - (i === k ? alpha : 0));
    let vNorm2 = 0;
    for (const value of v) vNorm2 += value * value;
    diagonal.push(alpha);
    if (vNorm2 === 0) continue;
    for (let j = k; j < p; j++) {
      let dot = 0;
      for (let i = k; i < n; i++) dot += (v[i - k] ?? 0) * (r[i]?.[j] ?? 0);
      const factor = (2 * dot) / vNorm2;
      for (let i = k; i < n; i++) {
        const row = r[i];
        if (row) row[j] = (row[j] ?? 0) - factor * (v[i - k] ?? 0);
      }
    }
    let dot = 0;
    for (let i = k; i < n; i++) dot += (v[i - k] ?? 0) * (q[i] ?? 0);
    const factor = (2 * dot) / vNorm2;
    for (let i = k; i < n; i++) q[i] = (q[i] ?? 0) - factor * (v[i - k] ?? 0);
  }
  const largest = diagonal.reduce((max, d) => Math.max(max, Math.abs(d)), 0);
  if (!(largest > 0) || diagonal.some((d) => Math.abs(d) <= largest * 1e-10)) return null;
  const b = new Array<number>(p).fill(0);
  for (let k = p - 1; k >= 0; k--) {
    let total = q[k] ?? 0;
    for (let j = k + 1; j < p; j++) total -= (r[k]?.[j] ?? 0) * (b[j] ?? 0);
    b[k] = total / (r[k]?.[k] ?? 1);
  }
  return b;
}

/** Coefficients of 1, x, x², … of the centred form, by Horner's rule on polynomials. */
function expand(centred: Centred): number[] {
  const { xMean, xScale, yMean, yScale, b } = centred;
  const a0 = -xMean / xScale;
  const a1 = 1 / xScale;
  let poly = [b[b.length - 1] ?? 0];
  for (let j = b.length - 2; j >= 0; j--) {
    const next = new Array<number>(poly.length + 1).fill(0);
    poly.forEach((c, i) => {
      next[i] = (next[i] ?? 0) + c * a0;
      next[i + 1] = (next[i + 1] ?? 0) + c * a1;
    });
    next[0] = (next[0] ?? 0) + (b[j] ?? 0);
    poly = next;
  }
  return poly.map((c, i) => (i === 0 ? yMean + yScale * c : yScale * c));
}

/** Least-squares polynomial of the given degree through the points. */
export function fitPolynomial(points: readonly Point[], degree: number): Fit {
  const p = degree + 1;
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const distinct = new Set(xs).size;
  if (distinct < p) throw new ToolError(s.needDistinct(degree, p, distinct));

  const xMean = mean(xs);
  const yMean = mean(ys);
  const xScale = xs.reduce((largest, x) => Math.max(largest, Math.abs(x - xMean)), 0);
  const ySpread = ys.reduce((largest, y) => Math.max(largest, Math.abs(y - yMean)), 0);
  if (!Number.isFinite(xScale) || !Number.isFinite(ySpread) || !(xScale > 0))
    throw new ToolError(s.rangeTooLarge);
  const yScale = ySpread > 0 ? ySpread : 1;

  const ts = xs.map((x) => (x - xMean) / xScale);
  const us = ys.map((y) => (y - yMean) / yScale);
  const rows = ts.map((t) => {
    const row = [1];
    for (let j = 1; j < p; j++) row.push((row[j - 1] ?? 1) * t);
    return row;
  });
  const b = leastSquares(rows, us, p);
  if (!b) throw new ToolError(s.illConditioned);
  const centred: Centred = { xMean, xScale, yMean, yScale, b };

  const fitted = xs.map((x) => predict({ centred }, x));
  const residuals = ys.map((y, i) => y - (fitted[i] ?? 0));

  // Sums of squares in units of yScale, so the squares of large values cannot overflow.
  const uMean = mean(us);
  let sse = 0;
  let sst = 0;
  us.forEach((u, i) => {
    sse += (u - centredValue(centred, ts[i] ?? 0)) ** 2;
    sst += (u - uMean) ** 2;
  });
  const n = points.length;
  const free = n - p;
  const rSquared = ySpread > 0 && sst > 0 ? Math.min(1, Math.max(0, 1 - sse / sst)) : null;
  const adjustedRSquared =
    rSquared !== null && free > 0 ? 1 - ((1 - rSquared) * (n - 1)) / free : null;
  const standardError = free > 0 ? yScale * Math.sqrt(sse / free) : null;

  const coefficients = expand(centred);
  if (coefficients.some((c) => !Number.isFinite(c))) throw new ToolError(s.rangeTooLarge);
  const tolerance = 1e-9 * (ySpread > 0 ? ySpread : Math.max(1, Math.abs(yMean)));
  const stable = xs.every(
    (x, i) => Math.abs(evaluate(coefficients, x) - (fitted[i] ?? 0)) <= tolerance,
  );

  return {
    degree,
    n,
    coefficients,
    centred,
    fitted,
    residuals,
    rSquared,
    adjustedRSquared,
    standardError,
    stable,
  };
}

/* ---- Text ---- */

const SUPERSCRIPT = ['⁰', '¹', '²', '³', '⁴', '⁵', '⁶', '⁷', '⁸', '⁹'];

function superscript(power: number): string {
  return String(power)
    .split('')
    .map((digit) => SUPERSCRIPT[Number(digit)] ?? digit)
    .join('');
}

/** A coefficient for an equation: six significant digits and a true minus sign. */
export function coefficientText(value: number): string {
  const snapped = Number(value.toPrecision(6));
  if (snapped === 0) return '0';
  const magnitude = Math.abs(snapped);
  const text =
    magnitude >= 1e6 || magnitude < 1e-4
      ? snapped.toExponential().replace(/\.?0+e/, 'e')
      : String(snapped);
  return text.replaceAll('-', '−');
}

/** The equation, highest power first: y = 2.5x² − 1.2x + 3. */
export function equationText(coefficients: readonly number[], variable = 'x'): string {
  const terms: string[] = [];
  for (let power = coefficients.length - 1; power >= 0; power--) {
    const value = coefficients[power] ?? 0;
    const magnitude = coefficientText(Math.abs(value));
    if (magnitude === '0') continue;
    const unit = power === 0 ? '' : power === 1 ? variable : code`${variable}${superscript(power)}`;
    const body = unit && magnitude === '1' ? unit : code`${magnitude}${unit}`;
    const negative = value < 0;
    if (terms.length === 0) terms.push(negative ? code`−${body}` : body);
    else terms.push(negative ? code`− ${body}` : code`+ ${body}`);
  }
  return code`y = ${terms.length ? terms.join(' ') : '0'}`;
}

const shown = (value: number | null) => (value === null ? s.notDefined : formatStat(value));

/* ---- Plot geometry ---- */

export const PLOT = { width: 640, height: 400, left: 64, right: 16, top: 16, bottom: 52 };

export type Tick = { at: number; label: string };
export type PlotModel = {
  points: { cx: number; cy: number }[];
  /** SVG path data for the fitted curve. */
  curve: string;
  xTicks: Tick[];
  yTicks: Tick[];
  xLabel: string;
  yLabel: string;
  alt: string;
  /** How many points there were, when fewer were drawn. */
  thinned: number | null;
};

/** Round tick values one, two or five times a power of ten apart, about `count` of them. */
export function niceTicks(min: number, max: number, count = 5): number[] {
  if (!(max > min)) return [min];
  const raw = (max - min) / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  const fraction = raw / power;
  const step = (fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10) * power;
  const ticks: number[] = [];
  // The small allowance keeps a bound that is itself a tick (−0.3 / 0.1) despite float error.
  const first = Math.ceil(min / step - 1e-9);
  for (let k = first; k * step <= max + step * 1e-9 && ticks.length < 20; k++) {
    const value = k * step;
    ticks.push(Math.abs(value) < step * 1e-9 ? 0 : Number(value.toPrecision(12)));
  }
  return ticks;
}

function padded(min: number, max: number): [number, number] {
  if (max > min) {
    const pad = (max - min) * 0.06;
    return [min - pad, max + pad];
  }
  const pad = Math.abs(min) * 0.1 || 1;
  return [min - pad, max + pad];
}

function extent(values: readonly number[]): [number, number] {
  let min = Infinity;
  let max = -Infinity;
  for (const value of values) {
    if (value < min) min = value;
    if (value > max) max = value;
  }
  return [min, max];
}

export function plotModel(dataset: Dataset, fit: Fit): PlotModel {
  const { points } = dataset;
  const [xMin, xMax] = extent(points.map((point) => point.x));
  const [yMin, yMax] = extent(points.map((point) => point.y));
  const [x0, x1] = padded(xMin, xMax);
  const [y0, y1] = padded(yMin, yMax);
  const innerW = PLOT.width - PLOT.left - PLOT.right;
  const innerH = PLOT.height - PLOT.top - PLOT.bottom;
  const sx = (x: number) => PLOT.left + ((x - x0) / (x1 - x0)) * innerW;
  const sy = (y: number) => PLOT.top + (1 - (y - y0) / (y1 - y0)) * innerH;
  const round = (value: number) => Math.round(value * 10) / 10;

  const step = points.length > PLOT_POINTS ? points.length / PLOT_POINTS : 1;
  const drawn: { cx: number; cy: number }[] = [];
  for (let i = 0; drawn.length < Math.min(PLOT_POINTS, points.length); i++) {
    const point = points[Math.floor(i * step)];
    if (!point) break;
    drawn.push({ cx: round(sx(point.x)), cy: round(sy(point.y)) });
  }

  // Sampled across the plot and broken where it leaves the frame by far, so a steep polynomial
  // does not draw a line towards infinity. The frame itself clips what remains.
  const samples = 240;
  const segments: string[] = [];
  let open = false;
  for (let i = 0; i <= samples; i++) {
    const x = x0 + ((x1 - x0) * i) / samples;
    const py = sy(predict(fit, x));
    if (!Number.isFinite(py) || py < -PLOT.height || py > 2 * PLOT.height) {
      open = false;
      continue;
    }
    segments.push(code`${open ? 'L' : 'M'}${round(sx(x))} ${round(py)}`);
    open = true;
  }

  return {
    points: drawn,
    curve: segments.join(' '),
    xTicks: niceTicks(x0, x1).map((at) => ({ at: round(sx(at)), label: formatStat(at) })),
    yTicks: niceTicks(y0, y1).map((at) => ({ at: round(sy(at)), label: formatStat(at) })),
    xLabel: dataset.xLabel ?? 'x',
    yLabel: dataset.yLabel ?? 'y',
    alt: s.plotAlt(
      points.length,
      equationText(fit.coefficients),
      formatStat(xMin),
      formatStat(xMax),
    ),
    thinned: points.length > PLOT_POINTS ? points.length : null,
  };
}

/* ---- The result ---- */

export type Analysis = { readout: Readout; plot: PlotModel | null; residuals: Readout | null };

function analyse(inputs: RegressionInputs): Analysis {
  const dataset = parseData(inputs.data);
  const degree = Math.min(MAX_DEGREE, Math.max(1, Math.round(Number(inputs.degree)) || 1));
  if (dataset.points.length < 2)
    return {
      readout: { summary: { tone: 'info', text: s.enterData }, sections: [] },
      plot: null,
      residuals: null,
    };

  const fit = fitPolynomial(dataset.points, degree);
  const equation = equationText(fit.coefficients);
  const [xMin, xMax] = extent(dataset.points.map((point) => point.x));

  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.rSquared, value: shown(fit.rSquared), hint: s.rSquaredHint },
        { label: s.adjustedRSquared, value: shown(fit.adjustedRSquared), hint: s.adjustedHint },
        { label: s.standardError, value: shown(fit.standardError), hint: s.standardErrorHint },
        { label: s.points, value: formatNumber(fit.n) },
      ],
    },
  ];

  const equationRows: ReadoutRow[] = [
    { label: s.equation, value: equation, mono: true, copy: true },
  ];
  if (!fit.stable) {
    const { xMean, xScale, yMean, yScale, b } = fit.centred;
    // yMean + yScale · Σ b_j ((x − xMean) / xScale)^j, in powers of (x − xMean).
    const centred = b.map((value, j) => (yScale * value) / xScale ** j + (j === 0 ? yMean : 0));
    equationRows.push({
      label: s.centred(formatStat(xMean)),
      value: equationText(centred, code`(x − ${coefficientText(xMean)})`),
      mono: true,
      copy: true,
    });
  }
  sections.push({ kind: 'rows', title: s.equationTitle, rows: equationRows });
  if (!fit.stable) sections.push({ kind: 'note', tone: 'warn', text: s.unstable });

  const coefficientRows: ReadoutRow[] = fit.coefficients.map((value, power) => ({
    label: power === 0 ? s.intercept : power === 1 && degree === 1 ? s.slope : s.power(power),
    value: formatStat(value),
    mono: true,
    copy: true,
  }));
  if (degree === 1 && fit.rSquared !== null) {
    const r = Math.sign(fit.coefficients[1] ?? 0) * Math.sqrt(fit.rSquared);
    coefficientRows.push({ label: s.correlation, value: formatStat(r), mono: true, copy: true });
  }
  sections.push({ kind: 'rows', title: s.coefficientsTitle, rows: coefficientRows });

  const predictText = inputs.predictAt.trim();
  if (predictText !== '') {
    const at = readNumber(predictText);
    if (at === null || !Number.isFinite(at)) throw new ToolError(s.badPrediction(predictText));
    sections.push({
      kind: 'rows',
      title: s.predictionTitle,
      rows: [
        {
          label: s.predicted(formatStat(at)),
          value: formatStat(predict(fit, at)),
          mono: true,
          copy: true,
        },
      ],
    });
    if (at < xMin || at > xMax)
      sections.push({
        kind: 'note',
        tone: 'warn',
        text: s.extrapolating(formatStat(xMin), formatStat(xMax)),
      });
  }

  if (fit.n === degree + 1) sections.push({ kind: 'note', tone: 'info', text: s.exactFit(fit.n) });
  if (fit.rSquared === null) sections.push({ kind: 'note', tone: 'info', text: s.constantY });

  const residualSections: ReadoutSection[] = [
    {
      kind: 'table',
      title: s.residualsTitle,
      columns: [s.colIndex, s.colX, s.colY, s.colFitted, s.colResidual],
      rows: dataset.points
        .slice(0, RESIDUAL_ROWS)
        .map((point, i) => [
          String(point.line),
          formatStat(point.x),
          formatStat(point.y),
          formatStat(fit.fitted[i] ?? 0),
          formatStat(fit.residuals[i] ?? 0),
        ]),
      numeric: [0, 1, 2, 3, 4],
    },
  ];
  if (dataset.points.length > RESIDUAL_ROWS)
    residualSections.push({
      kind: 'note',
      tone: 'info',
      text: s.moreResiduals(RESIDUAL_ROWS, dataset.points.length),
    });

  return {
    readout: {
      summary: {
        tone: 'ok',
        text:
          fit.rSquared === null
            ? s.summaryNoR2(equation)
            : s.summary(equation, formatStat(fit.rSquared)),
      },
      sections,
    },
    plot: plotModel(dataset, fit),
    residuals: { sections: residualSections },
  };
}

let last: { key: string; analysis: Analysis } | null = null;

/** The whole result for a form. The last one is kept: the plot and the table ask for it again. */
export function analyseRegression(inputs: RegressionInputs): Analysis {
  const key = JSON.stringify([inputs.data, inputs.degree, inputs.predictAt]);
  if (last?.key === key) return last.analysis;
  const analysis = analyse(inputs);
  last = { key, analysis };
  return analysis;
}

export function regressionReadout(inputs: RegressionInputs): Readout {
  return analyseRegression(inputs).readout;
}
