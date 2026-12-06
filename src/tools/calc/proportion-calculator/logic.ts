import {
  decimalExpansion,
  divide,
  formatFraction,
  fromNumber,
  multiply,
  toDecimalString,
  type Rational,
} from '@/engines/rational';
import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutStat } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export type Term = Inputs['unknown'];

const LETTER: Record<Term, string> = { a: s.termA, b: s.termB, c: s.termC, d: s.termD };

/** Decimal places shown for an answer that does not end. */
const PLACES = 10;

export type Solution = {
  term: Term;
  value: Rational;
  /** All four terms, the unknown filled in. */
  terms: Record<Term, Rational>;
  /** Cross-multiplied: unknown × divisor = product. */
  divisor: Rational;
  product: Rational;
};

/**
 * Solves A / B = C / D for the chosen term by cross-multiplying (A·D = B·C).
 * Exact: the numbers typed are read as the decimals they are, not as binary
 * approximations, so 0.1 : 0.3 = 1 : x gives exactly 3.
 */
export function solveProportion(inputs: Inputs): Solution {
  const term = inputs.unknown;
  const raw = { a: inputs.a, b: inputs.b, c: inputs.c, d: inputs.d };
  const known = (Object.keys(raw) as Term[]).filter((key) => key !== term);
  if (known.some((key) => !Number.isFinite(raw[key]))) throw new ToolError(s.enterAll);
  const value = (key: Term) => fromNumber(key === term ? 0 : raw[key]);
  const a = value('a');
  const b = value('b');
  const c = value('c');
  const d = value('d');
  if ((term !== 'b' && b.num === 0n) || (term !== 'd' && d.num === 0n)) {
    throw new ToolError(s.zeroDenominator);
  }

  const divisor = { a: d, b: c, c: b, d: a }[term];
  const product = term === 'a' || term === 'd' ? multiply(b, c) : multiply(a, d);
  if (divisor.num === 0n) {
    if (product.num === 0n) throw new ToolError(s.anyValue, { detail: s.anyValueDetail });
    throw new ToolError(s.noSolution, { detail: s.noSolutionDetail });
  }
  const answer = divide(product, divisor);
  if ((term === 'b' || term === 'd') && answer.num === 0n) {
    throw new ToolError(s.noSolution, { detail: s.noSolutionDetail });
  }
  const terms = { a, b, c, d, [term]: answer } as Record<Term, Rational>;
  return { term, value: answer, terms, divisor, product };
}

/** A value as people write it: an exact decimal when it ends, else rounded with the fraction alongside. */
export function show(r: Rational): { text: string; exact: boolean } {
  const expansion = decimalExpansion(r, 30);
  const exact = expansion.repeating === '' && !expansion.truncated;
  const text = exact ? toDecimalString(r, 30) : toDecimalString(r, PLACES);
  return { text: text.replace('-', '−'), exact };
}

function fraction(r: Rational): string {
  return formatFraction(r).replace('-', '−');
}

export function proportionReadout(inputs: Inputs): Readout {
  const { term, value, terms, divisor, product } = solveProportion(inputs);
  const letter = LETTER[term];
  const answer = show(value);
  const t = (key: Term) => (key === term ? letter : show(terms[key]).text);
  const all = (key: Term) => show(terms[key]).text;
  const ratio = show(divide(terms.a, terms.b));
  const stat: ReadoutStat = {
    label: s.answer,
    value: s.unknownIs(letter, answer.text),
    hint: answer.exact ? undefined : s.exactly(fraction(value)),
  };
  const crossLeft =
    term === 'a' || term === 'd' ? `${t('a')} × ${t('d')}` : `${t('b')} × ${t('c')}`;
  const crossRight =
    term === 'a' || term === 'd' ? `${t('b')} × ${t('c')}` : `${t('a')} × ${t('d')}`;
  return {
    summary: { tone: 'ok', text: s.unknownIs(letter, answer.text) },
    sections: [
      {
        kind: 'stats',
        stats: [
          stat,
          { label: s.asRatio, value: `${all('a')} : ${all('b')} = ${all('c')} : ${all('d')}` },
          {
            label: s.ratioValue,
            value: ratio.text,
            hint: ratio.exact ? undefined : s.rounded,
          },
        ],
      },
      {
        kind: 'rows',
        title: s.steps,
        rows: [
          {
            label: s.stepSetUp,
            value: `${t('a')} / ${t('b')} = ${t('c')} / ${t('d')}`,
            mono: true,
          },
          { label: s.stepCross, value: `${crossLeft} = ${crossRight}`, mono: true },
          {
            label: s.stepDivide(show(divisor).text),
            value: `${letter} = ${show(product).text} / ${show(divisor).text} = ${answer.text}`,
            mono: true,
          },
          {
            label: s.stepCheck,
            value: `${all('a')} / ${all('b')} = ${all('c')} / ${all('d')} = ${ratio.text}`,
            mono: true,
          },
        ],
      },
    ],
  };
}
