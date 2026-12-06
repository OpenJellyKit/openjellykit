import { formatStat, parseNumbers, summarize } from '@/engines/descriptive-stats';
import type { Readout, ReadoutRow } from '@/lib/readout';
import type { StatisticsInputs } from './options';
import { s } from './strings';

export type { StatisticsInputs };

/** Outliers and modes listed by value before the rest are only counted. */
const LISTED = 20;

const shown = (value: number | null) => (value === null ? '–' : formatStat(value));

function list(values: readonly number[]): { text: string; rest: number } {
  return {
    text: values.slice(0, LISTED).map(formatStat).join(', '),
    rest: Math.max(0, values.length - LISTED),
  };
}

export function statisticsReadout(inputs: StatisticsInputs): Readout {
  const values = parseNumbers(inputs.data);
  if (values.length === 0) return { summary: { tone: 'info', text: s.enterNumbers }, sections: [] };
  const stats = summarize(values, inputs.method);
  const one = stats.count < 2;

  const modes = list(stats.modes.values);
  const outliers = list(stats.outliers);
  const quartileRows: ReadoutRow[] = [
    { label: s.q1, value: shown(stats.q1), mono: true, copy: true },
    { label: s.median, value: shown(stats.median), mono: true, copy: true },
    { label: s.q3, value: shown(stats.q3), mono: true, copy: true },
    { label: s.iqr, value: shown(stats.iqr), mono: true, copy: true },
    { label: s.lowerFence, value: shown(stats.lowerFence), mono: true },
    { label: s.upperFence, value: shown(stats.upperFence), mono: true },
    {
      label: s.outliers,
      value:
        stats.outliers.length === 0 ? s.noOutliers : s.outlierList(outliers.text, outliers.rest),
      mono: stats.outliers.length > 0,
      tone: stats.outliers.length > 0 ? 'warn' : undefined,
      hint: stats.outliers.length > 0 ? s.outlierCount(stats.outliers.length) : undefined,
    },
  ];

  return {
    summary: {
      tone: 'ok',
      text: s.summary(stats.count, formatStat(stats.mean), formatStat(stats.median)),
    },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.mean, value: formatStat(stats.mean) },
          { label: s.median, value: formatStat(stats.median) },
          stats.modes.values.length === 0
            ? { label: s.mode, value: s.noMode, hint: s.noModeHint }
            : {
                label: s.mode,
                value: s.modes(modes.text, modes.rest),
                hint: s.modeHint(stats.modes.count),
              },
          {
            label: s.sampleSd,
            value: formatStat(stats.sampleSd),
            hint: one ? s.needTwo : s.sampleSdHint,
          },
          { label: s.range, value: formatStat(stats.range) },
        ],
      },
      {
        kind: 'rows',
        title: s.centre,
        rows: [
          { label: s.count, value: String(stats.count), mono: true },
          { label: s.sum, value: formatStat(stats.sum), mono: true, copy: true },
          { label: s.mean, value: formatStat(stats.mean), mono: true, copy: true },
          { label: s.minimum, value: formatStat(stats.min), mono: true },
          { label: s.maximum, value: formatStat(stats.max), mono: true },
        ],
      },
      {
        kind: 'rows',
        title: s.spread,
        rows: [
          {
            label: s.sampleSdLong,
            value: formatStat(stats.sampleSd),
            mono: true,
            copy: !one,
            hint: one ? s.needTwo : undefined,
          },
          { label: s.populationSd, value: formatStat(stats.populationSd), mono: true, copy: true },
          {
            label: s.sampleVariance,
            value: formatStat(stats.sampleVariance),
            mono: true,
            hint: one ? s.needTwo : undefined,
          },
          { label: s.populationVariance, value: formatStat(stats.populationVariance), mono: true },
          { label: s.range, value: formatStat(stats.range), mono: true },
        ],
      },
      { kind: 'rows', title: s.quartiles, rows: quartileRows },
      ...(stats.q1 === null || stats.q3 === null
        ? [{ kind: 'note' as const, tone: 'info' as const, text: s.notEnoughForQuartiles }]
        : []),
    ],
  };
}
