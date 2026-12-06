import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'linear-regression-calculator',
  category: 'data',
  title: 'Linear and Polynomial Regression Calculator',
  description:
    'Fit a straight line or a polynomial up to degree 6 to x and y data, with the equation, R², residuals, a prediction and a scatter plot.',
  intro:
    'Paste pairs of numbers, one x and y per line, straight from a spreadsheet, and see the least-squares line through them: its equation, slope and intercept, R² and adjusted R², the standard error, the correlation coefficient and every residual, with a scatter plot of the points and the fitted line.\n\nWhen a straight line is the wrong shape, choose a quadratic, cubic or higher polynomial up to degree 6. Enter an x value to predict y there; the result warns when that x lies outside your data, where a fitted curve is least to be trusted.',
  keywords: [
    'line of best fit',
    'least squares',
    'trend line',
    'r squared',
    'coefficient of determination',
    'slope and intercept',
    'curve fitting',
    'quadratic regression',
    'residuals',
    'scatter plot',
    'correlation',
  ],
  related: [
    'data/statistics-calculator',
    'data/standard-deviation-calculator',
    'data/normal-distribution-calculator',
    'data/average-calculator',
    'data/csv-analyzer',
  ],
  howItWorks: [
    'The coefficients minimise the sum of squared vertical distances from the points to the curve (ordinary least squares).',
    'Before fitting, x and y are centred on their means and scaled to the range −1 to 1, and the system is solved by QR decomposition rather than the normal equations, so large values such as years or prices in the millions keep their precision.',
    'R² is the share of the variation in y that the curve explains. Adjusted R² and the standard error take the number of coefficients into account, so they are only defined with more points than coefficients.',
    'A fit of degree d needs at least d + 1 different x values. Repeated x values are allowed; each point counts once.',
  ],
  faq: [
    {
      q: 'How should I enter the data?',
      a: 'One point per line, x first and then y, separated by a comma, tab, semicolon or spaces, as cells copied from two spreadsheet columns arrive. Use a point for decimals. A first line of column names is read as axis labels, and blank lines or lines starting with # are skipped.',
    },
    {
      q: 'Which degree should I choose?',
      a: 'Start with a straight line and look at the residuals: if they curve in a clear pattern, try degree 2 or 3. A higher degree always raises R², but it starts to follow the noise and can swing wildly between and beyond the points. Compare adjusted R², which allows for the extra coefficients.',
    },
    {
      q: 'Why does it show a second, centred equation?',
      a: 'When the x values are far from zero compared with their spread (years, for instance) and the degree is high, the expanded coefficients are huge numbers that cancel each other out, and typing them into another program would give the wrong curve. The tool then also shows the same curve in powers of x minus the mean of x, which keeps its precision.',
    },
    {
      q: 'How much data can it take?',
      a: 'Up to 10,000 points. The plot draws up to 2,000 of them, spread evenly through the data, and the residuals table lists the first 500; the fit always uses every point. The data is not put in the page address.',
    },
  ],
});
