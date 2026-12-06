import { solveRatio } from '@/engines/ad-metrics';
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export type ConversionResult = { conversions: number; visitors: number; rate: number };

function invalid(value: number, positive: boolean): boolean {
  return !Number.isFinite(value) || value < 0 || (positive && value === 0);
}

/** Rate = conversions ÷ visitors × 100, solved for whichever of the three is asked for. */
export function calculateConversionRate(inputs: Inputs): ConversionResult {
  const { solveFor } = inputs;
  if (solveFor !== 'visitors') {
    if (invalid(inputs.visitors, true)) throw new ToolError(s.enterVisitors);
    if (!Number.isInteger(inputs.visitors)) throw new ToolError(s.wholeVisitors);
  }
  if (solveFor !== 'conversions') {
    const positive = solveFor === 'visitors';
    if (invalid(inputs.conversions, positive)) {
      throw new ToolError(positive ? s.enterConversionsPositive : s.enterConversions);
    }
    if (!Number.isInteger(inputs.conversions)) throw new ToolError(s.wholeConversions);
  }
  if (solveFor !== 'rate') {
    const positive = solveFor === 'visitors';
    if (invalid(inputs.rate, positive)) {
      throw new ToolError(positive ? s.enterRatePositive : s.enterRate);
    }
  }
  const unknown =
    solveFor === 'rate' ? 'rate' : solveFor === 'conversions' ? 'numerator' : 'denominator';
  const solved = solveRatio(
    unknown,
    { rate: inputs.rate, numerator: inputs.conversions, denominator: inputs.visitors },
    100,
  );
  return { conversions: solved.numerator, visitors: solved.denominator, rate: solved.rate };
}

export function conversionReadout(inputs: Inputs): Readout {
  const result = calculateConversionRate(inputs);
  const rate = s.percent(formatNumber(result.rate, 4));
  const conversions = formatNumber(result.conversions, 2);
  const visitors = formatNumber(result.visitors, 2);
  const notes: ReadoutSection[] = [];
  const solvedCount =
    inputs.solveFor === 'conversions'
      ? result.conversions
      : inputs.solveFor === 'visitors'
        ? result.visitors
        : undefined;
  if (solvedCount !== undefined && !Number.isInteger(solvedCount)) {
    notes.push({
      kind: 'note',
      tone: 'info',
      text: s.fractional(formatNumber(solvedCount, 2), formatNumber(Math.round(solvedCount), 0)),
    });
  }
  if (result.rate > 100) notes.push({ kind: 'note', tone: 'warn', text: s.overHundred });
  return {
    summary: { tone: 'ok', text: s.summary(conversions, visitors, rate) },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.rateField, value: rate },
          { label: s.conversions, value: conversions },
          { label: s.visitors, value: visitors },
        ],
      },
      ...notes,
      {
        kind: 'rows',
        title: s.working,
        rows: [
          {
            label: s.formula,
            value: s.formulaValue(conversions, visitors, formatNumber(result.rate, 4)),
            mono: true,
            copy: true,
          },
          ...(result.conversions > 0
            ? [
                {
                  label: s.perConversion,
                  value: formatNumber(result.visitors / result.conversions, 2),
                },
              ]
            : []),
        ],
      },
    ],
  };
}
