import { formatNumber } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** 1st, 2nd, 3rd, 11th, 22nd, 12.5th. */
function ordinal(value: number): string {
  const text = formatNumber(value, 4);
  if (!Number.isInteger(value)) return `${text}th`;
  const tens = value % 100;
  const ones = value % 10;
  const suffix =
    tens >= 11 && tens <= 13
      ? 'th'
      : ones === 1
        ? 'st'
        : ones === 2
          ? 'nd'
          : ones === 3
            ? 'rd'
            : 'th';
  return `${text}${suffix}`;
}

export const s = defineStrings('data/percentile-calculator', {
  formTitle: 'Your data',
  resultTitle: 'Percentiles',
  data: 'Numbers',
  dataHelp: 'Separated by spaces, commas, semicolons or new lines.',
  dataPlaceholder: '15, 20, 35, 40, 50',
  mode: 'Find',
  modePercentile: 'Value at a percentile',
  modeRank: 'Percentile rank of a value',
  percent: 'Percentile',
  value: 'Value',
  method: 'Method',
  inclusive: 'Inclusive (Excel PERCENTILE.INC)',
  exclusive: 'Exclusive (Excel PERCENTILE.EXC)',
  nearest: 'Nearest rank',
  enterNumbers: 'Enter at least one number to see its percentiles.',
  ordinal: (percent: number) => `${ordinal(percent)} percentile`,
  atPercentile: (percent: number, value: string) =>
    `The ${ordinal(percent)} percentile is ${value}.`,
  noValueThere: (percent: number) =>
    `The exclusive method has no ${ordinal(percent)} percentile for this many values.`,
  noValueThereHint: 'Add values, choose a percentile nearer the middle, or use another method.',
  rankSummary: (value: string, rank: string) => `${value} has a percentile rank of ${rank}.`,
  percentText: (value: number) => `${formatNumber(value, 2)}%`,
  byMethod: 'By method',
  quartiles: 'Quartiles',
  q1: 'First quartile (25th)',
  median: 'Median (50th)',
  q3: 'Third quartile (75th)',
  iqr: 'Interquartile range',
  rank: 'Percentile rank',
  rankHint: 'Values below, plus half of those equal',
  below: 'Values below',
  equal: 'Values equal',
  above: 'Values above',
  percentBelow: 'Share below',
  percentAtOrBelow: 'Share at or below',
  count: 'Count',
  none: '–',
});
