import { solveRatio } from '@/engines/ad-metrics';
import { ToolError } from '@/lib/errors';
import { formatFixed, formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export type CpmResult = { spend: number; impressions: number; cpm: number };

function invalid(value: number, positive: boolean): boolean {
  return !Number.isFinite(value) || value < 0 || (positive && value === 0);
}

/** CPM = spend ÷ impressions × 1,000, solved for whichever of the three is asked for. */
export function calculateCpm(inputs: Inputs): CpmResult {
  const { solveFor } = inputs;
  if (solveFor !== 'spend' && invalid(inputs.spend, false)) throw new ToolError(s.enterSpend);
  if (solveFor !== 'impressions') {
    const positive = solveFor === 'cpm';
    if (invalid(inputs.impressions, positive)) {
      throw new ToolError(positive ? s.enterImpressions : s.enterImpressionsZero);
    }
    if (!Number.isInteger(inputs.impressions)) throw new ToolError(s.wholeImpressions);
  }
  if (solveFor !== 'cpm') {
    const positive = solveFor === 'impressions';
    if (invalid(inputs.cpm, positive)) {
      throw new ToolError(positive ? s.enterCpmPositive : s.enterCpm);
    }
  }
  const unknown = solveFor === 'cpm' ? 'rate' : solveFor === 'spend' ? 'numerator' : 'denominator';
  const solved = solveRatio(
    unknown,
    { rate: inputs.cpm, numerator: inputs.spend, denominator: inputs.impressions },
    1000,
  );
  return { spend: solved.numerator, impressions: solved.denominator, cpm: solved.rate };
}

export function cpmReadout(inputs: Inputs): Readout {
  const result = calculateCpm(inputs);
  const spend = formatFixed(result.spend, 2);
  const impressions = formatNumber(result.impressions, 2);
  const cpm = formatNumber(result.cpm, 4);
  const notes: ReadoutSection[] = [];
  if (inputs.solveFor === 'impressions' && !Number.isInteger(result.impressions)) {
    notes.push({
      kind: 'note',
      tone: 'info',
      text: s.fractional(impressions, formatNumber(Math.floor(result.impressions), 0)),
    });
  }
  return {
    summary: { tone: 'ok', text: s.summary(spend, impressions, cpm) },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.cpmField, value: cpm },
          { label: s.spendField, value: spend },
          { label: s.impressions, value: impressions },
        ],
      },
      ...notes,
      {
        kind: 'rows',
        title: s.working,
        rows: [
          {
            label: s.formula,
            value: s.formulaValue(spend, impressions, cpm),
            mono: true,
            copy: true,
          },
          { label: s.perImpression, value: formatNumber(result.cpm / 1000, 6), mono: true },
        ],
      },
      { kind: 'note', tone: 'neutral', text: s.currencyNote },
    ],
  };
}
