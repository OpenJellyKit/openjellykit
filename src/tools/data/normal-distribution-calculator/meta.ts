import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'normal-distribution-calculator',
  category: 'data',
  title: 'Normal Distribution Calculator',
  description:
    'Find probabilities, z-scores and percentiles under any normal distribution, with the area shaded on a bell curve.',
  intro:
    'Enter a mean and a standard deviation, then ask a question: the chance of a value below x, above x, between two values or outside them, or the value that marks a given percentile. The answer comes with the z-scores, the complement, the working and a bell curve with the area shaded.\n\nIt replaces a printed z-table and gives more digits: far-out tails such as six standard deviations are computed directly, not rounded to zero.',
  keywords: [
    'z score',
    'z table',
    'bell curve',
    'gaussian',
    'cdf',
    'inverse normal',
    'percentile',
    'probability',
    'standard normal',
    'tail area',
    'invnorm',
    'normalcdf',
  ],
  related: [
    'data/standard-deviation-calculator',
    'data/percentile-calculator',
    'data/statistics-calculator',
    'data/linear-regression-calculator',
  ],
  howItWorks: [
    'Each value is turned into a z-score, z = (x − μ) / σ: how many standard deviations it sits from the mean.',
    'The area under the standard normal curve up to z is computed with a double-precision approximation of the cumulative distribution, working from whichever tail is smaller so tiny probabilities keep their digits.',
    'For the inverse, the z for the chosen percentile is found by a rational approximation refined once against the same function, then turned back into x = μ + zσ.',
    'The curve spans at least four standard deviations either side of the mean and widens to show values out to eight.',
  ],
  faq: [
    {
      q: 'How accurate are the probabilities?',
      a: 'To roughly twelve significant digits across the range, including far tails: the chance of a value more than ten standard deviations below the mean comes out as about 7.6 × 10^-24, not zero. Results are rounded to six decimals for display.',
    },
    {
      q: 'Is P(X ≤ x) different from P(X < x)?',
      a: 'No. In a continuous distribution any single exact value has probability zero, so including or excluding the endpoint changes nothing.',
    },
    {
      q: 'How do I use it as a z-table?',
      a: 'Set the mean to 0 and the standard deviation to 1. The value you enter is then the z-score itself, and the area to the left is what a standard z-table lists.',
    },
    {
      q: 'Why can I not ask for the 0th or 100th percentile?',
      a: 'A normal distribution has no smallest or largest value, so those percentiles are infinite. Any percentile strictly between 0 and 100 works, however close to either end.',
    },
  ],
});
