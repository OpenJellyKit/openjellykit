import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'average-calculator',
  category: 'data',
  title: 'Average Calculator',
  description:
    'Paste a list of numbers to get its mean, median and mode, along with the count, the sum, the smallest and largest values and the range.',
  intro:
    'Paste a column from a spreadsheet, a row of test scores or any list of numbers, and this tool works out the three everyday averages at once: the mean (the total divided by how many there are), the median (the middle value once the list is sorted) and the mode (the value that turns up most often). It also shows the count, the sum, the smallest and largest values and the range.\n\nNumbers can be separated by new lines, commas, semicolons, spaces or tabs. The working is shown with your figures, so you can check the arithmetic or copy it into a report.',
  keywords: [
    'mean',
    'median',
    'mode',
    'arithmetic mean',
    'sum of numbers',
    'find the average',
    'mean median mode',
    'average of a list',
    'count numbers',
    'range',
  ],
  related: [
    'data/weighted-average-calculator',
    'data/statistics-calculator',
    'data/standard-deviation-calculator',
    'data/percentile-calculator',
    'calc/percentage-calculator',
  ],
  howItWorks: [
    'The list is split on new lines, commas, semicolons, spaces and tabs, and each item is read as a number. The first item that is not a number is named, with its position, so you can fix it.',
    'The sum uses compensated addition and results are kept to fifteen significant digits, so 0.1 + 0.2 shows as 0.3 rather than 0.30000000000000004.',
    'The median is the middle value of the sorted list, or the halfway point between the two middle values when the count is even.',
    'The mode is every value that appears most often. When no value appears more often than the others, the tool says there is none instead of picking one.',
    'Everything runs in your browser, and the list is kept in the page address so a calculation can be bookmarked or shared as a link.',
  ],
  faq: [
    {
      q: 'Which average should I use?',
      a: 'The mean uses every value, so a single extreme value pulls it a long way. The median ignores how extreme the ends are, which makes it the better summary for skewed data such as house prices or salaries. The mode suits values that repeat, such as shoe sizes or survey ratings.',
    },
    {
      q: 'Can I write 1,200 or use a comma for decimals?',
      a: 'No. A comma always separates two numbers here, so 1,200 is read as 1 and 200, and 2,5 as 2 and 5. Write thousands without a separator (1200) and use a point for decimals (2.5).',
    },
    {
      q: 'What happens when two values tie for the mode?',
      a: 'Both are listed, smallest first, together with how many times each appears. If more than ten values tie, the first ten are shown and the rest are counted.',
    },
    {
      q: 'How long can the list be?',
      a: 'Up to 100,000 numbers, or 200,000 characters of text, whichever comes first. If a paste reaches the character limit the tool warns you that the end of it was cut off.',
    },
    {
      q: 'What does rounding change?',
      a: 'It rounds the mean and median to the number of decimal places you choose, rounding halves away from zero (1.005 becomes 1.01). The count, sum, mode and range are always shown in full.',
    },
  ],
  limits: { maxTextBytes: 1024 * 1024 },
});
