import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'text-to-ascii-codes',
  category: 'code',
  title: 'Text to ASCII Codes',
  description:
    'List the decimal code of every character in your text, such as 72 105 for Hi, and turn a list of codes back into text.',
  intro:
    'Get the number behind each character: H is 72, a space is 32, a new line is 10. Codes come out in decimal, one per character, separated by spaces, commas or new lines, ready for a spreadsheet, an exercise or a char() call.\n\nCharacters beyond ASCII get their Unicode code point, which for the first 128 characters is the same as the ASCII code: é is 233 and 😀 is 128512. Prefer byte values? Set "One number per" to UTF-8 byte. Switch the direction to turn a list of codes back into text.',
  keywords: [
    'ascii code',
    'ascii value',
    'char code',
    'character code',
    'decimal code',
    'ord',
    'charcodeat',
    'codes to text',
  ],
  faq: [
    {
      q: 'What code does a character outside ASCII get?',
      a: 'Its Unicode code point. ASCII only defines codes 0 to 127; Unicode keeps those and continues beyond, so é is 233 and 😀 is 128512. Pure ASCII text gives exactly the ASCII codes.',
    },
    {
      q: 'How do I turn codes back into text?',
      a: 'Switch the direction to "Numbers to text" and paste the codes separated by spaces, commas or new lines. Each must be a whole number no higher than 1114111, the last Unicode code point.',
    },
    {
      q: 'Is the emoji code the same as charCodeAt in JavaScript?',
      a: 'No. charCodeAt returns UTF-16 code units, which splits an emoji into two numbers. This tool gives the single code point, the same as codePointAt.',
    },
  ],
  accepts: {
    kinds: ['textual'],
    maxFiles: 1,
    action: 'Show character codes',
    intent: 'convert',
    relevance: 10,
    boostWhen: ['small'],
  },
  produces: { kinds: ['text/plain'] },
  preset: { of: 'code/text-to-hex', values: { format: 'decimal', units: 'codepoints' } },
});
