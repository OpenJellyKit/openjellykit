import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'unicode-escape-converter',
  category: 'code',
  title: 'Unicode Escape Converter',
  description:
    'Escape text as \\uXXXX, \\u{…}, HTML numeric references or CSS escapes, or turn such escapes back into readable text.',
  intro:
    'Source files, JSON payloads, HTML and style sheets all have their own way of writing a character that is awkward to type or must stay ASCII. Pick the style you need and this tool escapes your text as you type: \\u00e9 for JavaScript, JSON and Java, \\u{1F600} for modern JavaScript, &#233; or &#xE9; for HTML, and \\e9 for CSS.\n\nIt works the other way too. Paste a string full of escapes and read the text it stands for. Surrogate pairs are joined into the emoji they encode, and an escape that names no valid character is replaced with � and counted rather than silently dropped.',
  keywords: [
    'unescape',
    'unicode escape',
    'escape sequence',
    'json unicode',
    'html entity',
    'numeric character reference',
    'css escape',
    'surrogate pair',
    'non-ascii',
  ],
  related: [
    'code/unicode-code-points',
    'code/html-entity-encoder',
    'code/string-escaper',
    'code/unicode-character-inspector',
    'code/url-encoder',
    'code/text-to-hex',
  ],
  howItWorks: [
    'Escaping reads the text one code point at a time. By default it escapes only what is not plain printable ASCII, plus the style’s own escape character (\\ or &) so that the result reads back exactly.',
    'The \\uXXXX style writes characters beyond U+FFFF as a surrogate pair, as JavaScript, JSON and Java require; the other styles write the code point directly.',
    'A CSS escape is followed by a space only when the next character would otherwise be read as part of it.',
    'Unescaping reads only the family you choose (JavaScript, HTML or CSS), so other backslashes and ampersands in your text are left alone.',
  ],
  faq: [
    {
      q: 'Which style should I use for JSON?',
      a: 'The \\uXXXX style. JSON accepts only four-digit escapes, so emoji are written as two escapes (a surrogate pair), which every JSON parser joins back together.',
    },
    {
      q: 'Does it decode named entities such as &eacute;?',
      a: 'No. It handles numeric references only (&#233; and &#xE9;). Named entities need a table of more than two thousand names, which the HTML entity tools handle.',
    },
    {
      q: 'Why did part of my text become �?',
      a: 'The escape there names no valid character: a lone surrogate such as \\uD83D without its partner, a value above 10FFFF, or zero in HTML and CSS. A note says how many were replaced.',
    },
  ],
  accepts: {
    kinds: ['textual'],
    maxFiles: 1,
    action: 'Escape non-ASCII',
    intent: 'convert',
    relevance: 10,
    boostWhen: ['small'],
  },
  produces: { kinds: ['text/plain'] },
  limits: { maxTextBytes: 2 * 1024 * 1024 },
});
