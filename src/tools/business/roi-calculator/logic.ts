import { ToolError } from '@/lib/errors';
import { formatFixed, formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export type RoiResult = {
  gain: number;
  /** Total return as a fraction of the amount invested. */
  roi: number;
  /** Compound annual rate, as a fraction. */
  annualized: number;
  years: number;
};

const MAX_AMOUNT = 1e15;
const PER_YEAR = { years: 1, months: 12, days: 365.25 } as const;

export function calculateRoi({ invested, returned, period, unit }: Inputs): RoiResult {
  if (!(invested > 0)) throw new ToolError(s.enterInvested);
  if (!(returned >= 0)) throw new ToolError(s.enterReturned);
  if (invested > MAX_AMOUNT || returned > MAX_AMOUNT) throw new ToolError(s.tooLarge);
  if (!(period > 0)) throw new ToolError(s.enterPeriod);
  const years = period / PER_YEAR[unit];
  if (years > 1000) throw new ToolError(s.periodTooLong);

  const gain = returned - invested;
  const ratio = returned / invested;
  // A very short winning period annualizes to a rate too large to represent; say so plainly.
  const annualized = ratio ** (1 / years) - 1;
  if (!Number.isFinite(annualized)) throw new ToolError(s.tooLarge);
  return { gain, roi: gain / invested, annualized, years };
}

export function roiReadout(inputs: Inputs): Readout {
  const result = calculateRoi(inputs);
  const pct = (fraction: number) => s.percent(formatNumber(fraction * 100, 2));
  const losing = result.gain < 0;
  return {
    summary: {
      tone: losing ? 'warn' : 'ok',
      text: (losing ? s.summaryLoss : s.summaryGain)(
        pct(Math.abs(result.roi)),
        pct(result.annualized),
      ),
    },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.roi, value: pct(result.roi) },
          { label: s.annualized, value: pct(result.annualized), hint: s.annualizedHint },
          { label: losing ? s.loss : s.gain, value: formatFixed(Math.abs(result.gain), 2) },
        ],
      },
      ...(result.years < 1
        ? [{ kind: 'note' as const, tone: 'warn' as const, text: s.shortNote }]
        : []),
      {
        kind: 'rows',
        title: s.details,
        rows: [
          {
            label: s.multiple,
            value: s.times(formatNumber(inputs.returned / inputs.invested, 4)),
            mono: true,
          },
          {
            label: s.yearsHeld,
            value: s.yearsValue(formatNumber(result.years, 4)),
            mono: true,
            hint: inputs.unit === 'years' ? undefined : s.daysNote,
          },
        ],
      },
    ],
  };
}
