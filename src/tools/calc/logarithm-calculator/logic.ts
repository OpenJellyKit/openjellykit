import { formatReal, tidy } from '@/engines/number-display';
import { ToolError } from '@/lib/errors';
import type { Readout } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { Inputs } from './options';
import { s } from './strings';

const SUBSCRIPT = '₀₁₂₃₄₅₆₇₈₉';

function checkX(x: number): void {
  if (!Number.isFinite(x)) throw new ToolError(s.enterX);
  if (x <= 0) {
    throw new ToolError(s.notPositive, { detail: x === 0 ? s.zeroDetail : s.negativeDetail });
  }
}

function checkBase(base: number): void {
  if (!Number.isFinite(base)) throw new ToolError(s.enterBase);
  if (base <= 0 || base === 1)
    throw new ToolError(s.badBase, { detail: base === 1 ? s.badBaseDetail : undefined });
}

/**
 * log_b(x). Bases 10, 2 and e use the dedicated functions, which are exact at
 * powers of the base. Any other base goes through ln x / ln b and is snapped
 * to a whole number when the base really reaches x at that power, so
 * log₃(81) is 4, not 4.000000000000001.
 */
export function logarithm(x: number, base: number): number {
  checkX(x);
  checkBase(base);
  if (base === 10) return Math.log10(x);
  if (base === 2) return Math.log2(x);
  if (base === Math.E) return Math.log(x);
  const value = Math.log(x) / Math.log(base);
  const whole = Math.round(value);
  if (Math.abs(value - whole) < 1e-9 && base ** whole === x) return whole;
  return value;
}

export function baseOf(inputs: Inputs): number {
  switch (inputs.base) {
    case '10':
      return 10;
    case '2':
      return 2;
    case 'e':
      return Math.E;
    case 'custom':
      return inputs.customBase;
  }
}

/** "log₂", "ln", or "log_2.5" where subscripts have no decimal point. */
export function logName(inputs: Inputs): string {
  if (inputs.base === 'e') return code`ln`;
  const base = formatReal(baseOf(inputs));
  if (/^\d+$/.test(base)) return code`log${base.replace(/\d/g, (d) => SUBSCRIPT[Number(d)] ?? d)}`;
  return code`log_${base}`;
}

export function logarithmReadout(inputs: Inputs): Readout {
  const base = baseOf(inputs);
  const value = logarithm(inputs.x, base);
  const x = formatReal(inputs.x);
  const name = logName(inputs);
  const result = formatReal(value);
  const back = base ** value;
  const exact = Number.isInteger(value) && base ** value === inputs.x;
  const baseText = inputs.base === 'e' ? 'e' : formatReal(base);
  return {
    summary: { tone: 'ok', text: `${name}(${x}) = ${result}` },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.answer, value: result, hint: exact ? s.exact : s.rounded },
          { label: s.ln, value: formatReal(Math.log(inputs.x)) },
          { label: s.log10, value: formatReal(Math.log10(inputs.x)) },
          { label: s.log2, value: formatReal(Math.log2(inputs.x)) },
        ],
      },
      {
        kind: 'rows',
        title: s.working,
        rows: [
          {
            label: s.changeOfBase,
            value: `${name}(${x}) = ln(${x}) / ln(${baseText}) = ${formatReal(tidy(Math.log(inputs.x)))} / ${formatReal(Math.log(base))}`,
            mono: true,
          },
          { label: s.check, value: `${baseText}^${result} = ${formatReal(back)}`, mono: true },
        ],
      },
    ],
  };
}
