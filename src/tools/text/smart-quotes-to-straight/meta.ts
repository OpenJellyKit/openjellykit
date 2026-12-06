import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'smart-quotes-to-straight',
  category: 'text',
  title: 'Smart Quotes to Straight Quotes',
  description:
    'Replace curly quotes, apostrophes, dashes and ellipses with plain ASCII characters, or turn straight ones into typographic ones.',
  intro:
    'Word processors and phones turn quotes into curly ones as you type. That looks right in a document but breaks code, JSON, command lines, CSV imports and some older systems. Paste the text here to get plain straight quotes, ASCII hyphens and three dots back.\n\nGoing the other way, Straight to curly turns typed quotes into opening and closing ones from their context, recognises apostrophes in words like "don’t" and "’90s", and turns double hyphens into em dashes.',
  keywords: [
    'curly quotes',
    'typographic quotes',
    'straight apostrophe',
    'ascii quotes',
    'em dash',
    'en dash',
    'ellipsis',
    'smartypants',
    'fix quotes in code',
  ],
  related: [
    'text/text-cleaner',
    'text/find-and-replace',
    'text/whitespace-visualizer',
    'text/case-converter',
    'text/strip-html-tags',
  ],
  howItWorks: [
    'Curly to straight replaces single and double curly quotes (including low and reversed ones) and prime marks with \' and ", en dashes, minus signs and hyphen variants with -, em dashes with --, and the ellipsis character with three dots.',
    'Straight to curly decides each quote from the character before it: after a space, a bracket, a dash or the start of the text it opens; otherwise it closes. A quote before "90s", "tis", "em" or "n" is an apostrophe.',
    'In that direction, -- and --- become an em dash, a hyphen with a space on each side becomes an en dash, and three dots become an ellipsis.',
  ],
  faq: [
    {
      q: 'Are guillemets such as « and » changed?',
      a: 'No. They are the correct quotation marks in French and many other languages, not a typing accident, so they are left alone along with every other character not listed here.',
    },
    {
      q: 'Will Straight to curly get every quote right?',
      a: 'It follows the same context rules typesetting tools use and gets ordinary prose right. Unusual cases, such as a quote that opens straight after a letter, or inch marks after a number, may need fixing by hand. Do not use it on code.',
    },
    {
      q: 'Why does an em dash become two hyphens?',
      a: 'Two hyphens is the usual way to type an em dash in plain text, and it lets Straight to curly turn it back into the same dash.',
    },
  ],
  accepts: {
    kinds: ['text/plain', 'text/markdown'],
    maxFiles: 1,
    action: 'Straighten quotes',
    intent: 'edit',
    relevance: 15,
  },
  produces: { kinds: ['text/plain'] },
  limits: { maxTextBytes: 5 * 1024 * 1024 },
});
