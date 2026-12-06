import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'text-to-binary',
  category: 'code',
  title: 'Text to Binary Converter',
  description:
    'Write any text as 8-bit binary, one group of ones and zeros per UTF-8 byte, and decode binary back to text.',
  intro:
    'See exactly which bits a piece of text is made of. Each UTF-8 byte becomes a group of eight ones and zeros, so the letter A is 01000001 and an emoji takes four groups. It is handy for teaching, for puzzles, and for checking bit patterns by hand.\n\nSwitch the direction to decode binary back to text. Groups can be separated by spaces, commas or new lines, carry a 0b prefix, or run together in one long string whose length is a multiple of eight.',
  keywords: [
    'binary code',
    'binary translator',
    'ones and zeros',
    'string to binary',
    'binary to text',
    'bits',
    '8-bit',
    'ascii binary',
  ],
  faq: [
    {
      q: 'Why are some characters more than one group of eight?',
      a: 'The text is encoded as UTF-8 first. Basic Latin letters, digits and punctuation take one byte each, but accented letters take two, most other scripts three, and emoji four.',
    },
    {
      q: 'Can it read binary without spaces?',
      a: 'Yes, as long as the run is a multiple of eight digits long. Shorter groups separated by spaces, such as 1000001 without its leading zero, are read as well.',
    },
    {
      q: 'Is the binary of a character always the same?',
      a: 'In UTF-8, yes: the same character always gives the same bytes. Other encodings such as UTF-16 would give different bits, which is why this tool states that it uses UTF-8.',
    },
  ],
  accepts: {
    kinds: ['textual'],
    maxFiles: 1,
    action: 'Show as binary',
    intent: 'convert',
    relevance: 10,
    boostWhen: ['small'],
  },
  produces: { kinds: ['text/plain'] },
  preset: { of: 'code/text-to-hex', values: { format: 'binary' } },
});
