import { formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('data/standard-deviation-calculator', {
  formTitle: 'Your data',
  resultTitle: 'Standard deviation',
  data: 'Numbers',
  dataHelp: 'Separated by spaces, commas, semicolons or new lines.',
  dataPlaceholder: '2, 4, 4, 4, 5, 5, 7, 9',
  kind: 'Your data is',
  sample: 'A sample',
  population: 'The whole population',
  kindHelp: 'A sample divides by n − 1; a whole population divides by n.',
  enterNumbers: 'Enter at least one number to see its standard deviation.',
  needTwo:
    'A sample needs at least two values; with one there is nothing to estimate the spread from.',
  summarySample: (sd: string) => `Sample standard deviation: ${sd}.`,
  summaryPopulation: (sd: string) => `Population standard deviation: ${sd}.`,
  sampleSd: 'Sample SD (s)',
  populationSd: 'Population SD (σ)',
  sampleVariance: 'Sample variance (s²)',
  populationVariance: 'Population variance (σ²)',
  mean: 'Mean',
  count: 'Count (n)',
  divideBy: (divisor: number) => `Divides by ${formatNumber(divisor)}`,
  steps: 'Worked out',
  stepMean: 'Mean',
  stepMeanValue: (sum: string, count: number, mean: string) =>
    `${sum} ÷ ${formatNumber(count)} = ${mean}`,
  stepSquares: 'Sum of squared deviations',
  stepSquaresValue: (total: string) => `Σ(x − mean)² = ${total}`,
  stepVariance: 'Variance',
  stepVarianceValue: (total: string, divisor: string, variance: string) =>
    `${total} ÷ ${divisor} = ${variance}`,
  stepSd: 'Standard deviation',
  stepSdValue: (variance: string, sd: string) => `√${variance} = ${sd}`,
  divisorSample: (count: number) => `(${formatNumber(count)} − 1)`,
  divisorPopulation: (count: number) => formatNumber(count),
  table: 'Each value',
  value: 'Value (x)',
  deviation: 'x − mean',
  squared: '(x − mean)²',
  tableCut: (shown: number, total: number) =>
    `The table shows the first ${formatNumber(shown)} of ${pluralize(total, 'value')}; the results use them all.`,
});
