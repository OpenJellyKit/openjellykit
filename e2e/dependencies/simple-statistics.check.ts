// Descriptive statistics and a regression, with textbook answers.
export const runsIn = ['browser', 'node'] as const;

export const expected = {
  mean: 5,
  median: 4.5,
  mode: 4,
  populationSd: 2,
  sampleVariance: 32 / 7,
  line: { m: 2, b: 1 },
  rSquared: 1,
  // Linear interpolation between order statistics (R type 7, a spreadsheet QUARTILE.INC).
  quartiles: [4, 5.5],
};

export default async function check() {
  const ss = await import('simple-statistics');
  const data = [2, 4, 4, 4, 5, 5, 7, 9];
  const points = [
    [0, 1],
    [1, 3],
    [2, 5],
  ];
  const line = ss.linearRegression(points);
  return {
    mean: ss.mean(data),
    median: ss.median(data),
    mode: ss.mode(data),
    populationSd: ss.standardDeviation(data),
    sampleVariance: ss.sampleVariance(data),
    line,
    rSquared: ss.rSquared(points, ss.linearRegressionLine(line)),
    quartiles: [ss.quantile(data, 0.25), ss.quantile(data, 0.75)],
  };
}
