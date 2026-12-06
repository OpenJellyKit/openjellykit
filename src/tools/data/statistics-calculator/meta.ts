import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'statistics-calculator',
  category: 'data',
  title: 'Statistics Calculator',
  description:
    'Paste a list of numbers and get the mean, median, mode, range, variance, standard deviation, quartiles and outliers.',
  intro:
    'Paste a column of numbers from a spreadsheet, a report or an experiment and see its descriptive statistics at once: the centre (mean, median and mode), the spread (range, variance and standard deviation, both sample and population), and the quartiles with any outliers flagged.\n\nResults update as you type. Sums are computed with compensation and the variance in two passes, so large values such as timestamps or prices in the millions keep their precision.',
  keywords: [
    'mean',
    'median',
    'mode',
    'average',
    'variance',
    'standard deviation',
    'quartiles',
    'outliers',
    'descriptive statistics',
    'iqr',
  ],
  related: [
    'data/standard-deviation-calculator',
    'data/percentile-calculator',
    'data/average-calculator',
    'data/weighted-average-calculator',
    'data/csv-analyzer',
  ],
  howItWorks: [
    'Numbers can be separated by spaces, commas, semicolons or line breaks. Use a point for decimals; scientific notation such as 1.5e3 is accepted.',
    'The sample standard deviation divides by n − 1 and estimates the spread of a wider population from a sample; the population figure divides by n and describes exactly the values given.',
    'Quartiles use linear interpolation by default, matching Excel’s QUARTILE.INC. The exclusive method matches QUARTILE.EXC, and nearest rank always picks one of your values.',
    'Outliers are values more than 1.5 interquartile ranges below the first quartile or above the third (Tukey’s fences).',
  ],
  faq: [
    {
      q: 'Why does my quartile differ from another calculator?',
      a: 'There are several accepted ways to compute quartiles, and they disagree on small data sets. Pick the method that matches the software you compare with: inclusive for Excel QUARTILE.INC, Google Sheets QUARTILE and NumPy’s default; exclusive for Excel QUARTILE.EXC.',
    },
    {
      q: 'What if there is no mode?',
      a: 'When every value occurs exactly once there is no mode, and the result says so. When several values tie for most frequent, all of them are listed.',
    },
    {
      q: 'Can I use a comma as the decimal separator?',
      a: 'No: a comma separates values here, so 3,5 is read as two numbers, 3 and 5. Replace decimal commas with points first.',
    },
    {
      q: 'How many numbers can it take?',
      a: 'Up to 100,000 values. The numbers are not put in the page address, so a large or private data set is never part of a link.',
    },
  ],
});
