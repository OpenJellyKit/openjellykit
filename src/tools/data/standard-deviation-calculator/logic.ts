import { formatStat, mean, parseNumbers, spread, sum } from '@/engines/descriptive-stats';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { DeviationInputs } from './options';
import { s } from './strings';

export type { DeviationInputs };

/** A readout table renders every row, so the breakdown stops here and says so. */
const TABLE_ROWS = 200;

export function deviationReadout(inputs: DeviationInputs): Readout {
  const values = parseNumbers(inputs.data);
  if (values.length === 0) return { summary: { tone: 'info', text: s.enterNumbers }, sections: [] };
  const n = values.length;
  const centre = mean(values);
  const result = spread(values);
  const sample = inputs.kind === 'sample';
  if (sample && n < 2) return { summary: { tone: 'warn', text: s.needTwo }, sections: [] };

  const sd = sample ? result.sampleSd : result.populationSd;
  const variance = sample ? result.sampleVariance : result.populationVariance;
  const divisor = sample ? n - 1 : n;

  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        {
          label: sample ? s.sampleSd : s.populationSd,
          value: formatStat(sd),
          hint: s.divideBy(divisor),
        },
        {
          label: sample ? s.sampleVariance : s.populationVariance,
          value: formatStat(variance),
        },
        sample
          ? {
              label: s.populationSd,
              value: formatStat(result.populationSd),
              hint: s.divideBy(n),
            }
          : {
              label: s.sampleSd,
              value: formatStat(result.sampleSd),
              hint: n > 1 ? s.divideBy(n - 1) : undefined,
            },
        { label: s.mean, value: formatStat(centre) },
        { label: s.count, value: formatStat(n) },
      ],
    },
    {
      kind: 'rows',
      title: s.steps,
      rows: [
        {
          label: s.stepMean,
          value: s.stepMeanValue(formatStat(sum(values)), n, formatStat(centre)),
          mono: true,
        },
        {
          label: s.stepSquares,
          value: s.stepSquaresValue(formatStat(result.sumOfSquares)),
          mono: true,
        },
        {
          label: s.stepVariance,
          value: s.stepVarianceValue(
            formatStat(result.sumOfSquares),
            sample ? s.divisorSample(n) : s.divisorPopulation(n),
            formatStat(variance),
          ),
          mono: true,
        },
        {
          label: s.stepSd,
          value: s.stepSdValue(formatStat(variance), formatStat(sd)),
          mono: true,
          copy: true,
        },
      ],
    },
    {
      kind: 'table',
      title: s.table,
      columns: [s.value, s.deviation, s.squared],
      numeric: [0, 1, 2],
      rows: values.slice(0, TABLE_ROWS).map((value) => {
        const deviation = value - centre;
        return [formatStat(value), formatStat(deviation), formatStat(deviation * deviation)];
      }),
    },
  ];
  if (n > TABLE_ROWS)
    sections.push({ kind: 'note', tone: 'info', text: s.tableCut(TABLE_ROWS, n) });

  return {
    summary: {
      tone: 'ok',
      text: sample ? s.summarySample(formatStat(sd)) : s.summaryPopulation(formatStat(sd)),
    },
    sections,
  };
}
