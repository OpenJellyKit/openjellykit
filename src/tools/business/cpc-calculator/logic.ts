import { solveRatio } from '@/engines/ad-metrics';
import { ToolError } from '@/lib/errors';
import { formatFixed, formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export type CpcResult = { spend: number; clicks: number; cpc: number };

function invalid(value: number, positive: boolean): boolean {
  return !Number.isFinite(value) || value < 0 || (positive && value === 0);
}

/** CPC = spend ÷ clicks, solved for whichever of the three is asked for. */
export function calculateCpc(inputs: Inputs): CpcResult {
  const { solveFor } = inputs;
  if (solveFor !== 'spend' && invalid(inputs.spend, false)) throw new ToolError(s.enterSpend);
  if (solveFor !== 'clicks') {
    const positive = solveFor === 'cpc';
    if (invalid(inputs.clicks, positive)) {
      throw new ToolError(positive ? s.enterClicks : s.enterClicksZero);
    }
    if (!Number.isInteger(inputs.clicks)) throw new ToolError(s.wholeClicks);
  }
  if (solveFor !== 'cpc') {
    const positive = solveFor === 'clicks';
    if (invalid(inputs.cpc, positive)) {
      throw new ToolError(positive ? s.enterCpcPositive : s.enterCpc);
    }
  }
  const unknown = solveFor === 'cpc' ? 'rate' : solveFor === 'spend' ? 'numerator' : 'denominator';
  const solved = solveRatio(
    unknown,
    { rate: inputs.cpc, numerator: inputs.spend, denominator: inputs.clicks },
    1,
  );
  return { spend: solved.numerator, clicks: solved.denominator, cpc: solved.rate };
}

export function cpcReadout(inputs: Inputs): Readout {
  const result = calculateCpc(inputs);
  const spend = formatFixed(result.spend, 2);
  const clicks = formatNumber(result.clicks, 2);
  // Cost per click is often a few cents, so keep enough digits to tell bids apart.
  const cpc = formatNumber(result.cpc, 4);
  const notes: ReadoutSection[] = [];
  if (inputs.solveFor === 'clicks' && !Number.isInteger(result.clicks)) {
    notes.push({
      kind: 'note',
      tone: 'info',
      text: s.fractional(clicks, formatNumber(Math.floor(result.clicks), 0)),
    });
  }
  return {
    summary: { tone: 'ok', text: s.summary(spend, clicks, cpc) },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.cpcField, value: cpc },
          { label: s.spendField, value: spend },
          { label: s.clicks, value: clicks },
        ],
      },
      ...notes,
      {
        kind: 'rows',
        title: s.working,
        rows: [
          { label: s.formula, value: s.formulaValue(spend, clicks, cpc), mono: true, copy: true },
          ...(result.cpc > 0
            ? [{ label: s.clicksPerHundred, value: formatNumber(100 / result.cpc, 2) }]
            : []),
        ],
      },
      { kind: 'note', tone: 'neutral', text: s.currencyNote },
    ],
  };
}
