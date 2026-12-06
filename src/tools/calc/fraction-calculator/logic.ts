import { gcd, lcm } from '@/engines/integer-math';
import {
  decimalExpansion,
  divide,
  formatFraction,
  parseRational,
  rational,
  toMixed,
  type Rational,
} from '@/engines/rational';
import { isToolError, ToolError } from '@/lib/errors';
import type { Readout, ReadoutRow } from '@/lib/readout';
import { MAX_LENGTH, type Inputs } from './options';
import { s } from './strings';

export type Operation = Inputs['operation'];

const SYMBOL: Record<Operation, string> = {
  add: '+',
  subtract: '−',
  multiply: '×',
  divide: '÷',
};

/** Decimal places shown before a long repeating block is cut short. */
export const DECIMAL_DIGITS = 60;

function read(text: string, label: (message: string) => string): Rational {
  try {
    return parseRational(text, MAX_LENGTH);
  } catch (error) {
    if (isToolError(error)) throw new ToolError(label(error.message), { detail: error.detail });
    throw error;
  }
}

/** A numerator or factor in a worked step: negatives in brackets so signs stay readable. */
function term(n: bigint): string {
  return n < 0n ? `(${n.toString().replace('-', '−')})` : n.toString();
}

function fraction(num: bigint, den: bigint): string {
  return den === 1n ? num.toString().replace('-', '−') : `${num}/${den}`.replace('-', '−');
}

export function formatMixed(r: Rational): string {
  const { negative, whole, num, den } = toMixed(r);
  const sign = negative ? '−' : '';
  if (num === 0n) return `${sign}${whole}`;
  if (whole === 0n) return `${sign}${num}/${den}`;
  return `${sign}${whole} ${num}/${den}`;
}

export function formatDecimal(r: Rational, digits = DECIMAL_DIGITS) {
  const expansion = decimalExpansion(r, digits);
  const sign = expansion.negative ? '−' : '';
  const tail = expansion.repeating
    ? `${expansion.fixed}(${expansion.repeating})`
    : expansion.fixed + (expansion.truncated ? '…' : '');
  return {
    text: tail ? `${sign}${expansion.whole}.${tail}` : `${sign}${expansion.whole}`,
    expansion,
  };
}

export type Calculation = {
  a: Rational;
  b: Rational;
  result: Rational;
  steps: { label: string; value: string }[];
};

export function calculate(
  firstText: string,
  operation: Operation,
  secondText: string,
): Calculation {
  const a = read(firstText, s.firstLabel);
  const b = read(secondText, s.secondLabel);
  const steps: { label: string; value: string }[] = [];
  steps.push({
    label: s.stepRead,
    value: `${fraction(a.num, a.den)} ${SYMBOL[operation]} ${fraction(b.num, b.den)}`,
  });

  let rawNum: bigint;
  let rawDen: bigint;
  if (operation === 'add' || operation === 'subtract') {
    const lcd = lcm(a.den, b.den);
    const an = a.num * (lcd / a.den);
    const bn = b.num * (lcd / b.den);
    if (a.den !== b.den) {
      steps.push({
        label: s.stepCommon(lcd.toString()),
        value: `${fraction(an, lcd)} ${SYMBOL[operation]} ${fraction(bn, lcd)}`,
      });
    }
    rawNum = operation === 'add' ? an + bn : an - bn;
    rawDen = lcd;
    steps.push({
      label: operation === 'add' ? s.stepCombineAdd : s.stepCombineSubtract,
      value: `(${term(an)} ${SYMBOL[operation]} ${term(bn)})/${lcd} = ${rawNum.toString().replace('-', '−')}/${lcd}`,
    });
  } else {
    let bn = b.num;
    let bd = b.den;
    if (operation === 'divide') {
      // The engine refuses division by zero in the same words everywhere.
      if (b.num === 0n) divide(a, b);
      bn = b.den;
      bd = b.num;
      if (bd < 0n) {
        bn = -bn;
        bd = -bd;
      }
      steps.push({
        label: s.stepFlip,
        value: `${fraction(a.num, a.den)} × ${fraction(bn, bd)}`,
      });
    }
    rawNum = a.num * bn;
    rawDen = a.den * bd;
    steps.push({
      label: s.stepMultiply,
      value: `(${term(a.num)} × ${term(bn)})/(${a.den} × ${bd}) = ${rawNum.toString().replace('-', '−')}/${rawDen}`,
    });
  }

  const result = rational(rawNum, rawDen);
  const divisor = gcd(rawNum, rawDen);
  if (divisor > 1n) {
    steps.push({
      label: s.stepSimplify(divisor.toString()),
      value: fraction(result.num, result.den),
    });
  } else {
    steps.push({ label: s.stepAlreadySimplest, value: fraction(result.num, result.den) });
  }
  if (result.den !== 1n && toMixed(result).whole !== 0n) {
    steps.push({ label: s.stepMixed, value: formatMixed(result) });
  }
  return { a, b, result, steps };
}

export function fractionReadout(inputs: Inputs): Readout {
  const { a, b, result, steps } = calculate(inputs.first, inputs.operation, inputs.second);
  const decimal = formatDecimal(result);
  const problem = `${formatMixed(a)} ${SYMBOL[inputs.operation]} ${formatMixed(b)}`;
  const rows: ReadoutRow[] = steps.map((step) => ({ ...step, mono: true }));
  return {
    summary: { tone: 'ok', text: s.equation(problem, formatMixed(result)) },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.simplified, value: formatFraction(result).replace('-', '−') },
          { label: s.mixed, value: formatMixed(result) },
          {
            label: s.decimal,
            value: decimal.text,
            hint: decimal.expansion.repeating
              ? s.repeatingHint
              : decimal.expansion.truncated
                ? s.truncatedHint(DECIMAL_DIGITS)
                : s.exactHint,
          },
        ],
      },
      { kind: 'rows', title: s.steps, rows },
    ],
  };
}
