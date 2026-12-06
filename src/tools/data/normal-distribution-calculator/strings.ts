import { defineStrings } from '@/lib/strings';

export const s = defineStrings('data/normal-distribution-calculator', {
  formTitle: 'Distribution',
  resultTitle: 'Result',
  mean: 'Mean (μ)',
  meanHelp: 'The centre of the distribution. Use 0 for the standard normal.',
  sd: 'Standard deviation (σ)',
  sdHelp: 'The spread. Use 1 for the standard normal.',
  find: 'Find',
  findBelow: 'P(X ≤ x): area to the left',
  findAbove: 'P(X ≥ x): area to the right',
  findBetween: 'P(a ≤ X ≤ b): area between',
  findOutside: 'P(X ≤ a or X ≥ b): both tails',
  findValue: 'x for a percentile (inverse)',
  x: 'Value (x)',
  lower: 'Lower value (a)',
  upper: 'Upper value (b)',
  percent: 'Percentile',
  percentHelp: 'The share of the distribution that lies below the value you want.',

  needMean: 'Enter a mean.',
  needSd: 'Enter a standard deviation.',
  sdPositive: 'The standard deviation must be greater than zero.',
  needX: 'Enter a value for x.',
  needBounds: 'Enter both a lower and an upper value.',
  boundsOrder: 'The lower value (a) must not be greater than the upper value (b).',
  needPercent: 'Enter a percentile.',
  percentRange:
    'The percentile must be greater than 0 and less than 100: at 0 and 100 the value is infinite.',

  qBelow: (x: string) => `P(X ≤ ${x})`,
  qAbove: (x: string) => `P(X ≥ ${x})`,
  qBetween: (a: string, b: string) => `P(${a} ≤ X ≤ ${b})`,
  qOutside: (a: string, b: string) => `P(X ≤ ${a} or X ≥ ${b})`,
  probabilitySummary: (question: string, p: string, percent: string) =>
    `${question} = ${p}, which is ${percent}.`,
  valueSummary: (percent: string, x: string) => `${percent} of the distribution lies below ${x}.`,
  details: 'Details',
  zScore: 'z-score',
  zLower: 'z-score of a',
  zUpper: 'z-score of b',
  percentile: 'Percentile of x',
  percentileHint: 'The share of the distribution below x.',
  density: 'Density at x, f(x)',
  formula: 'Working',
  zFormula: (x: string, mean: string, sd: string) => `z = (${x} − ${mean}) / ${sd}`,
  zFormulaPair: (a: string, b: string, mean: string, sd: string) =>
    `z = (${a} − ${mean}) / ${sd} and (${b} − ${mean}) / ${sd}`,
  valueFormula: (mean: string, z: string, sd: string) => `x = ${mean} + ${z} × ${sd}`,
  valueAt: 'Value (x)',
  belowShare: 'Share below x',
  aboveShare: 'Share above x',
  topCut: (percent: string) => `Value with ${percent} above it`,
  middle: (percent: string) => `Middle ${percent} lies between`,
  range: (a: string, b: string) => `${a} and ${b}`,
  continuousNote:
    'For a continuous distribution the chance of any single exact value is zero, so ≤ and < give the same answer, as do ≥ and >.',

  oneMinus: (tail: string) => `1 − ${tail}`,
  scientific: (mantissa: string, exponent: string) => `${mantissa} × 10^${exponent}`,
  percentValue: (value: string) => `${value}%`,
  percentTiny: 'less than 0.0001%',
  percentNearlyAll: 'more than 99.9999%',

  curveTitle: 'Curve',
  curveAlt: (mean: string, sd: string, percent: string) =>
    `A bell curve centred on ${mean} with standard deviation ${sd}; the shaded area is ${percent} of the total.`,
});
