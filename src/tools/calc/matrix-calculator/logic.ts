import { formatComplex, superscript } from '@/engines/number-display';
import { formatFraction, rational, type Rational } from '@/engines/rational';
import {
  addMatrices,
  characteristicPolynomial,
  determinant,
  eigenvalues,
  formatEntry,
  formatMatrix,
  identity,
  inverse,
  multiplyMatrices,
  nullSpace,
  parseMatrix,
  power,
  rank,
  scaleMatrix,
  size,
  subtractMatrices,
  trace,
  transpose,
  type Eigenvalue,
  type Matrix,
  type NumberStyle,
} from '@/engines/rational-matrix';
import { isToolError, ToolError } from '@/lib/errors';
import type { Readout, ReadoutSection } from '@/lib/readout';
import { MAX_POWER, type Inputs } from './options';
import { s } from './strings';

/** Decimal places shown in decimal style. */
export const PLACES = 6;

function read(text: string, name: string): Matrix {
  try {
    return parseMatrix(text);
  } catch (error) {
    if (!isToolError(error)) throw error;
    throw new ToolError(s.inMatrix(name), { detail: error.message });
  }
}

/** "λ³ − 6λ² + 11λ − 6", from coefficients constant term first. */
export function formatPolynomial(coefficients: Rational[], variable = 'λ'): string {
  const terms: string[] = [];
  for (let i = coefficients.length - 1; i >= 0; i--) {
    const c = coefficients[i] as Rational;
    if (c.num === 0n) continue;
    const negative = c.num < 0n;
    const magnitude = formatFraction(rational(negative ? -c.num : c.num, c.den));
    const power = i === 0 ? '' : i === 1 ? variable : `${variable}${superscript(i)}`;
    const body = i === 0 ? magnitude : magnitude === '1' ? power : `${magnitude}${power}`;
    if (terms.length === 0) terms.push(negative ? `−${body}` : body);
    else terms.push(negative ? `− ${body}` : `+ ${body}`);
  }
  return terms.length === 0 ? '0' : terms.join(' ');
}

/** An eigenvalue as text: exact where it is known exactly, else rounded. */
export function formatEigenvalue(e: Eigenvalue, style: NumberStyle): string {
  if (e.exactRe && e.im === 0) return formatEntry(e.exactRe, style, PLACES);
  if (e.exactRe && e.exactIm) {
    const negative = e.exactIm.num < 0n;
    const magnitude = rational(negative ? -e.exactIm.num : e.exactIm.num, e.exactIm.den);
    const im =
      magnitude.num === 1n && magnitude.den === 1n ? '' : formatEntry(magnitude, style, PLACES);
    const imaginary = `${im}i`;
    if (e.exactRe.num === 0n) return negative ? `−${imaginary}` : imaginary;
    return `${formatEntry(e.exactRe, style, PLACES)} ${negative ? '−' : '+'} ${imaginary}`;
  }
  return formatComplex(e.re, e.im);
}

function vectorText(v: Rational[]): string {
  return `(${v.map(formatFraction).join(', ')})`;
}

function matrixSections(m: Matrix, style: NumberStyle): ReadoutSection[] {
  const { rows, columns } = size(m);
  const sections: ReadoutSection[] = [
    { kind: 'code', title: s.result, text: formatMatrix(m, style, { places: PLACES }) },
    { kind: 'stats', stats: [{ label: s.size, value: s.sizeValue(rows, columns) }] },
  ];
  if (style === 'decimal')
    sections.push({ kind: 'note', tone: 'info', text: s.roundedNote(PLACES) });
  return sections;
}

function matrixReadout(m: Matrix, style: NumberStyle, extra: ReadoutSection[] = []): Readout {
  const { rows, columns } = size(m);
  return {
    summary: { tone: 'ok', text: s.summaryMatrix(rows, columns) },
    sections: [...matrixSections(m, style), ...extra],
  };
}

function eigenReadout(a: Matrix, style: NumberStyle): Readout {
  const values = eigenvalues(a);
  const n = size(a).rows;
  const rows = values.map((e) => {
    let vectors = s.noVector;
    if (e.exactRe && e.im === 0) {
      const shifted = subtractMatrices(a, scaleMatrix(identity(n), e.exactRe));
      vectors = nullSpace(shifted).map(vectorText).join(', ');
    }
    return [
      formatEigenvalue(e, style),
      String(e.multiplicity),
      (e.im === 0 ? e.exactRe : e.exactIm) ? s.exact : s.rounded,
      vectors,
    ];
  });
  const sections: ReadoutSection[] = [
    {
      kind: 'rows',
      rows: [
        {
          label: s.characteristicLabel,
          value: formatPolynomial(characteristicPolynomial(a)),
          mono: true,
          copy: true,
        },
      ],
      title: s.characteristic,
    },
    {
      kind: 'table',
      title: s.eigenTitle,
      columns: [s.eigenvalue, s.multiplicity, s.form, s.eigenvector],
      rows,
      numeric: [1],
    },
    { kind: 'note', tone: 'info', text: s.eigenNote },
  ];
  if (values.some((e) => e.ungrouped))
    sections.push({ kind: 'note', tone: 'warn', text: s.approxNote });
  const ungrouped = values.some((e) => e.ungrouped);
  const summary = ungrouped ? s.summaryEigenAll(values.length) : s.summaryEigen(values.length);
  return { summary: { tone: 'ok', text: summary }, sections };
}

export function calculate(inputs: Inputs): Readout {
  const style: NumberStyle = inputs.style;
  const a = read(inputs.a, 'A');
  switch (inputs.operation) {
    case 'add':
      return matrixReadout(addMatrices(a, read(inputs.b, 'B')), style);
    case 'subtract':
      return matrixReadout(subtractMatrices(a, read(inputs.b, 'B')), style);
    case 'multiply':
      return matrixReadout(multiplyMatrices(a, read(inputs.b, 'B')), style);
    case 'transpose':
      return matrixReadout(transpose(a), style);
    case 'power': {
      const k = inputs.exponent;
      if (!Number.isInteger(k) || k < 0 || k > MAX_POWER)
        throw new ToolError(s.badExponent(MAX_POWER));
      return matrixReadout(power(a, k), style);
    }
    case 'inverse': {
      const det = determinant(a);
      const result = inverse(a);
      return {
        summary: { tone: 'ok', text: s.summaryInverse },
        sections: [
          ...matrixSections(result, style),
          {
            kind: 'stats',
            stats: [{ label: s.determinant, value: formatEntry(det, style, PLACES) }],
          },
        ],
      };
    }
    case 'determinant': {
      const det = determinant(a);
      const text = formatEntry(det, style, PLACES);
      const hint =
        style === 'fraction' && det.den !== 1n ? formatEntry(det, 'decimal', PLACES) : undefined;
      return {
        summary: { tone: 'ok', text: s.summaryDeterminant(text) },
        sections: [
          {
            kind: 'stats',
            stats: [
              { label: s.determinant, value: text, hint },
              { label: s.trace, value: formatEntry(trace(a), style, PLACES) },
              { label: s.rank, value: String(rank(a)) },
            ],
          },
          { kind: 'note', tone: 'info', text: det.num === 0n ? s.singular : s.invertible },
        ],
      };
    }
    case 'rank': {
      const r = rank(a);
      const { rows, columns } = size(a);
      return {
        summary: { tone: 'ok', text: s.summaryRank(r) },
        sections: [
          {
            kind: 'stats',
            stats: [
              { label: s.rank, value: String(r) },
              { label: s.nullity, value: String(columns - r) },
              { label: s.size, value: s.sizeValue(rows, columns) },
            ],
          },
          {
            kind: 'note',
            tone: 'info',
            text: r === Math.min(rows, columns) ? s.fullRank : s.notFullRank(r, rows, columns),
          },
        ],
      };
    }
    case 'eigen':
      return eigenReadout(a, style);
  }
}
