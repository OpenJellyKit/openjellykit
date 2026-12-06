import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'character-counter',
  category: 'text',
  title: 'Character Counter',
  description:
    'Count characters with and without spaces, plus code points, UTF-16 units and UTF-8 bytes, for any text in any script.',
  intro:
    'Writing to a limit? Paste your text to see how many characters it has, with and without spaces, and what those characters are: letters, digits, punctuation, spaces and emoji.\n\nDifferent systems count differently, which is why a message that fits in one place is cut off in another. Alongside the count a person would make, this page shows the three counts software uses: Unicode code points, UTF-16 code units (what JavaScript and many web forms measure) and UTF-8 bytes (what a file or a database column stores).',
  keywords: [
    'letter count',
    'count characters',
    'characters without spaces',
    'byte count',
    'utf-8 bytes',
    'utf-16 length',
    'code points',
    'emoji length',
    'string length',
    'character limit',
  ],
  faq: [
    {
      q: 'Why does an emoji count as one character here but two elsewhere?',
      a: 'Many emoji are stored as two UTF-16 code units, and some (a flag, a family, a skin tone) as several code points joined together. This page counts what you see as one character, and also shows the code point, UTF-16 and UTF-8 counts so you can match whichever limit you are writing for.',
    },
    {
      q: 'Which count does a character limit use?',
      a: 'It depends on the system. Web forms and JavaScript usually count UTF-16 code units; databases and files limit UTF-8 bytes; most people and many writing apps count visible characters. When in doubt, stay under the largest of the three.',
    },
    {
      q: 'Are line breaks counted?',
      a: 'Yes. A line break is a character, counted under spaces and line breaks. The count without spaces leaves out spaces, tabs and line breaks alike.',
    },
  ],
  accepts: {
    kinds: ['textual'],
    maxFiles: 1,
    action: 'Count characters',
    intent: 'inspect',
    relevance: 20,
    text: ['prose'],
  },
  preset: { of: 'text/text-analyzer', values: { report: 'characters' } },
});
