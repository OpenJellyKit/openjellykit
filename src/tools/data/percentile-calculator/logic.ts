import {
  formatStat,
  parseNumbers,
  percentileRank,
  quantile,
  sortNumbers,
  type QuantileMethod,
} from '@/engines/descriptive-stats';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { PercentileInputs } from './options';
import { s } from './strings';

export type { PercentileInputs };

const METHODS: QuantileMethod[] = ['inclusive', 'exclusive', 'nearest'];

const shown = (value: number | null) => (value === null ? s.none : formatStat(value));

function quartileSection(sorted: readonly number[], method: QuantileMethod): ReadoutSection {
  const q1 = quantile(sorted, 25, method);
  const q3 = quantile(sorted, 75, method);
  return {
    kind: 'rows',
    title: s.quartiles,
    rows: [
      { label: s.q1, value: shown(q1), mono: true },
      { label: s.median, value: shown(quantile(sorted, 50, method)), mono: true },
      { label: s.q3, value: shown(q3), mono: true },
      { label: s.iqr, value: shown(q1 !== null && q3 !== null ? q3 - q1 : null), mono: true },
    ],
  };
}

function percentileReadout(sorted: readonly number[], inputs: PercentileInputs): Readout {
  const value = quantile(sorted, inputs.percent, inputs.method);
  const labels = { inclusive: s.inclusive, exclusive: s.exclusive, nearest: s.nearest };
  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        {
          label: s.ordinal(inputs.percent),
          value: shown(value),
          hint: value === null ? s.noValueThereHint : labels[inputs.method],
        },
        { label: s.count, value: formatStat(sorted.length) },
      ],
    },
    {
      kind: 'rows',
      title: s.byMethod,
      rows: METHODS.map((method) => ({
        label: labels[method],
        value: shown(quantile(sorted, inputs.percent, method)),
        mono: true,
        copy: quantile(sorted, inputs.percent, method) !== null,
      })),
    },
    quartileSection(sorted, inputs.method),
  ];
  return {
    summary:
      value === null
        ? { tone: 'warn', text: s.noValueThere(inputs.percent) }
        : { tone: 'ok', text: s.atPercentile(inputs.percent, formatStat(value)) },
    sections,
  };
}

function rankReadout(sorted: readonly number[], inputs: PercentileInputs): Readout {
  const rank = percentileRank(sorted, inputs.value);
  return {
    summary: {
      tone: 'ok',
      text: s.rankSummary(formatStat(inputs.value), s.percentText(rank.rank)),
    },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.rank, value: s.percentText(rank.rank), hint: s.rankHint },
          { label: s.percentBelow, value: s.percentText(rank.percentBelow) },
          { label: s.percentAtOrBelow, value: s.percentText(rank.percentAtOrBelow) },
        ],
      },
      {
        kind: 'rows',
        rows: [
          { label: s.below, value: formatStat(rank.below), mono: true },
          { label: s.equal, value: formatStat(rank.equal), mono: true },
          { label: s.above, value: formatStat(rank.above), mono: true },
          { label: s.count, value: formatStat(sorted.length), mono: true },
        ],
      },
      quartileSection(sorted, 'inclusive'),
    ],
  };
}

export function percentileCalculation(inputs: PercentileInputs): Readout {
  const values = parseNumbers(inputs.data);
  if (values.length === 0) return { summary: { tone: 'info', text: s.enterNumbers }, sections: [] };
  const sorted = sortNumbers(values);
  return inputs.mode === 'rank' ? rankReadout(sorted, inputs) : percentileReadout(sorted, inputs);
}
