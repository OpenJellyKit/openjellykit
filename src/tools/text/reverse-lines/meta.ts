import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'reverse-lines',
  category: 'text',
  title: 'Reverse Lines',
  description:
    'Flip the order of lines so the last one comes first, without changing the text on any line, to read a log or a list from the bottom up.',
  intro:
    'Turn a log that lists the oldest entry first into one that shows the newest first, invert a ranking, or read a list from the bottom up. Each line keeps its own text exactly; only the order of the lines is turned around.\n\nBlank lines are reversed along with everything else, and the line endings of the input are kept.',
  keywords: [
    'flip lines',
    'invert order',
    'bottom to top',
    'upside down list',
    'reverse list',
    'last line first',
  ],
  faq: [
    {
      q: 'Does it reverse the characters in each line?',
      a: 'No. Only the order of the lines changes. The words and letters on each line stay as they are.',
    },
    {
      q: 'What happens to a final line break?',
      a: 'If your text ends with a line break, the reversed text does too. It is not treated as an extra empty line.',
    },
  ],
  accepts: {
    kinds: ['textual'],
    maxFiles: 1,
    action: 'Flip line order',
    intent: 'edit',
    relevance: 15,
  },
  produces: { kinds: ['text/plain'] },
  preset: {
    of: 'text/text-cleaner',
    values: {
      order: 'reverse',
      stripInvisible: false,
      trimLines: false,
      collapseSpaces: false,
      removeEmpty: false,
    },
  },
});
