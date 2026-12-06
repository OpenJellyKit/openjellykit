import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('data/linear-regression-calculator', {
  formTitle: 'Data and model',
  resultTitle: 'Fit',
  data: 'x and y values',
  dataPlaceholder: '1, 2.1\n2, 3.9\n3, 6.2',
  dataHelp:
    'One point per line: x then y, separated by a comma, tab, semicolon or space. A first line of names is used to label the axes.',
  sampleData:
    'Hours studied, Exam score\n1, 52\n2, 55\n2.5, 61\n3, 58\n4, 66\n4.5, 69\n5, 70\n6, 77\n6.5, 75\n7, 83\n8, 85\n9, 91',
  degree: 'Model',
  linear: 'Linear (straight line)',
  quadratic: 'Quadratic (degree 2)',
  cubic: 'Cubic (degree 3)',
  quartic: 'Degree 4',
  quintic: 'Degree 5',
  sextic: 'Degree 6',
  predictAt: 'Predict y at x =',
  predictPlaceholder: 'e.g. 7.5',
  predictHelp: 'Optional. Leave empty to skip the prediction.',

  // Reading the data
  enterData: 'Enter at least two points, one x and y pair per line.',
  notANumber: (line: number, token: string) => `Line ${line}: “${token}” is not a number.`,
  needPair: (line: number, count: number) =>
    `Line ${line} has ${pluralize(count, 'value')}. Each line needs two: x, then y.`,
  emptyCell: (line: number) => `Line ${line} has an empty cell where a number should be.`,
  notFinite: (line: number, token: string) =>
    `Line ${line}: ${token} is too large to calculate with.`,
  tooMany: (max: string) => `This calculator takes up to ${max} points.`,
  badPrediction: (text: string) => `“${text}” is not a number to predict at.`,

  // Fitting
  needDistinct: (degree: number, need: number, have: number) =>
    `A degree-${degree} fit needs at least ${need} different x values; this data has ${have}.`,
  rangeTooLarge: 'The values are too large to fit: their differences overflow.',
  illConditioned:
    'The x values are too close together, relative to their size, for a fit of this degree. Try a lower degree, or subtract a common offset from x.',

  // Results
  summary: (equation: string, r2: string) => `${equation}, with R² = ${r2}.`,
  summaryNoR2: (equation: string) => `${equation}.`,
  rSquared: 'R²',
  rSquaredHint: 'Share of the variation in y the model explains',
  adjustedRSquared: 'Adjusted R²',
  adjustedHint: 'R² penalised for the number of coefficients',
  standardError: 'Standard error',
  standardErrorHint: 'Typical size of a residual, in units of y',
  points: 'Points',
  notDefined: '–',
  equationTitle: 'Equation',
  equation: 'Fitted equation',
  centred: (mean: string) => `Same curve, centred on x = ${mean}`,
  coefficientsTitle: 'Coefficients',
  intercept: 'Intercept (constant)',
  slope: 'Slope (x)',
  power: (power: number) => `Coefficient of x^${power}`,
  correlation: 'Correlation coefficient r',
  predictionTitle: 'Prediction',
  predicted: (x: string) => `Predicted y at x = ${x}`,
  extrapolating: (min: string, max: string) =>
    `This x lies outside the data (${min} to ${max}). A fitted curve is only a guide inside the range it was fitted on, and polynomials of higher degree can swing far away from the data outside it.`,
  exactFit: (count: number) =>
    `With ${pluralize(count, 'point')} and as many coefficients, the curve passes through every point exactly. There is nothing left to judge the fit by, so adjusted R² and the standard error are not defined.`,
  constantY: 'Every y value is the same, so there is no variation for R² to explain.',
  unstable:
    'The expanded equation loses precision at these x values because they are far from zero compared with their spread. The figures in this result use the centred form shown under it.',
  residualsTitle: 'Residuals',
  colIndex: 'Line',
  colX: 'x',
  colY: 'y',
  colFitted: 'Fitted y',
  colResidual: 'Residual',
  moreResiduals: (shown: number, total: number) =>
    `The first ${shown} of ${total} points are listed.`,

  // Plot
  plotTitle: 'Scatter plot',
  plotAlt: (count: number, equation: string, xMin: string, xMax: string) =>
    `Scatter plot of ${pluralize(count, 'point')} with x from ${xMin} to ${xMax}, and the fitted curve ${equation}.`,
  legendPoints: 'Data points',
  legendCurve: 'Fitted curve',
  plotTooMany: (shown: number, total: number) =>
    `The plot shows ${shown} of the ${total} points, spread evenly through the data; the fit uses all of them.`,
});
