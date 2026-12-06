import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'text-to-octal',
  category: 'code',
  title: 'Text to Octal Converter',
  description:
    'Show every UTF-8 byte of your text as a three-digit octal number, and turn octal sequences back into text.',
  intro:
    'Octal still turns up in C and shell string escapes such as \\303\\251, in older protocol documents and in file permission habits. This converter writes each UTF-8 byte of your text as a base-8 number from 000 to 377, optionally with a 0o prefix.\n\nIn the other direction it reads octal bytes separated by spaces or commas, written as C-style escapes with a backslash, or run together in groups of three, and decodes them as UTF-8 text.',
  keywords: [
    'base 8',
    'octal escape',
    'string to octal',
    'octal to text',
    'octal to ascii',
    'c string escape',
    'byte values',
  ],
  faq: [
    {
      q: 'What is the largest octal value for one byte?',
      a: '377, which is 255 in decimal. Anything larger cannot be a single byte, so the tool refuses it and names the number.',
    },
    {
      q: 'Can I paste escapes such as \\110\\151 straight from source code?',
      a: 'Yes. Backslashes and 0o prefixes are treated as separators, so \\110\\151 reads as the two bytes 110 and 151, which spell Hi.',
    },
    {
      q: 'Why do accented letters give two numbers?',
      a: 'They take two bytes in UTF-8. é, for example, is the bytes 303 and 251 in octal. Plain ASCII characters always take one.',
    },
  ],
  accepts: {
    kinds: ['textual'],
    maxFiles: 1,
    action: 'Show as octal',
    intent: 'convert',
    relevance: 5,
  },
  produces: { kinds: ['text/plain'] },
  preset: { of: 'code/text-to-hex', values: { format: 'octal' } },
});
