import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'shuffle-lines',
  category: 'text',
  title: 'Shuffle Lines',
  description:
    'Put lines in a random order using an unbiased shuffle driven by the browser secure random generator.',
  intro:
    'Randomise a list of names for a draw, quiz questions, playlist entries or test data. Every possible order is equally likely: the lines are shuffled with the Fisher-Yates method, fed by the cryptographic random generator built into your browser.\n\nThe text on each line is left as it is. Change any option or edit the text to shuffle again.',
  keywords: [
    'randomize',
    'random order',
    'scramble list',
    'random picker',
    'mix lines',
    'randomise list',
  ],
  faq: [
    {
      q: 'Is the shuffle really fair?',
      a: 'Yes. Fisher-Yates gives every ordering the same chance when its random numbers are uniform, and the numbers come from the browser cryptographic generator with rejection sampling, so no ordering is favoured.',
    },
    {
      q: 'Can I get the same order again?',
      a: 'No. There is no seed, so every shuffle is new. Copy or download a result you want to keep.',
    },
  ],
  accepts: {
    kinds: ['textual'],
    maxFiles: 1,
    action: 'Randomize order',
    intent: 'edit',
    relevance: 15,
  },
  produces: { kinds: ['text/plain'] },
  preset: {
    of: 'text/text-cleaner',
    values: {
      order: 'shuffle',
      stripInvisible: false,
      trimLines: false,
      collapseSpaces: false,
      removeEmpty: false,
    },
  },
});
