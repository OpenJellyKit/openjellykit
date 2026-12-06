import { solveRatio, type RatioValues } from '@/engines/ad-metrics';
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export type CtrResult = { clicks: number; impressions: number; ctr: number };

function requireCount(value: number, positive: boolean, message: string, whole: string): void {
  if (!Number.isFinite(value) || value < 0 || (positive && value === 0)) {
    throw new ToolError(message);
  }
  if (!Number.isInteger(value)) throw new ToolError(whole);
}

function requireRate(value: number, positive: boolean, message: string): void {
  if (!Number.isFinite(value) || value < 0 || (positive && value === 0)) {
    throw new ToolError(message);
  }
}

/** CTR = clicks ÷ impressions × 100, solved for whichever of the three is asked for. */
export function calculateCtr(inputs: Inputs): CtrResult {
  const { solveFor } = inputs;
  if (solveFor !== 'impressions') {
    requireCount(inputs.impressions, true, s.enterImpressions, s.wholeImpressions);
  }
  if (solveFor !== 'clicks') {
    requireCount(
      inputs.clicks,
      solveFor === 'impressions',
      solveFor === 'impressions' ? s.enterClicksPositive : s.enterClicks,
      s.wholeClicks,
    );
  }
  if (solveFor !== 'ctr') {
    requireRate(
      inputs.ctr,
      solveFor === 'impressions',
      solveFor === 'impressions' ? s.enterCtrPositive : s.enterCtr,
    );
  }
  const known: RatioValues = {
    rate: inputs.ctr,
    numerator: inputs.clicks,
    denominator: inputs.impressions,
  };
  const unknown = solveFor === 'ctr' ? 'rate' : solveFor === 'clicks' ? 'numerator' : 'denominator';
  const solved = solveRatio(unknown, known, 100);
  return { clicks: solved.numerator, impressions: solved.denominator, ctr: solved.rate };
}

export function ctrReadout(inputs: Inputs): Readout {
  const result = calculateCtr(inputs);
  const ctr = s.percent(formatNumber(result.ctr, 4));
  const clicks = formatNumber(result.clicks, 2);
  const impressions = formatNumber(result.impressions, 2);
  const notes: ReadoutSection[] = [];
  const solvedCount =
    inputs.solveFor === 'clicks'
      ? result.clicks
      : inputs.solveFor === 'impressions'
        ? result.impressions
        : undefined;
  if (solvedCount !== undefined && !Number.isInteger(solvedCount)) {
    notes.push({
      kind: 'note',
      tone: 'info',
      text: s.fractional(formatNumber(solvedCount, 2), formatNumber(Math.round(solvedCount), 0)),
    });
  }
  if (result.ctr > 100) notes.push({ kind: 'note', tone: 'warn', text: s.overHundred });
  return {
    summary: { tone: 'ok', text: s.summary(clicks, impressions, ctr) },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.ctrField, value: ctr },
          { label: s.clicks, value: clicks },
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
            value: s.formulaValue(clicks, impressions, formatNumber(result.ctr, 4)),
            mono: true,
            copy: true,
          },
          ...(result.clicks > 0
            ? [
                {
                  label: s.oneIn,
                  value: s.oneInValue(formatNumber(result.impressions / result.clicks, 2)),
                },
              ]
            : []),
        ],
      },
    ],
  };
}
