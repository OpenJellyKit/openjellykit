import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'url-decoder',
  category: 'code',
  title: 'URL Decoder',
  description:
    'Turn %20, %C3%A9 and other percent-encoded sequences back into readable text, and see exactly which sequences are broken.',
  intro:
    'A link from a log file, a redirect parameter or an analytics report often arrives as a wall of %2F, %3D and %E2%9C%93. Paste it here to read what it actually says. Multi-byte characters such as accents, Chinese and emoji are put back together from their UTF-8 bytes.\n\nWhere decodeURIComponent would throw away the whole string over one bad sequence, this page decodes everything it can and leaves the rest untouched: a lone % or a byte that is not valid UTF-8 stays as written, and a note gives the count and the position of the first one. Turn on "Read + as a space" for query strings and form posts.',
  keywords: [
    'percent decode',
    'urldecode',
    'decodeuricomponent',
    'unescape url',
    'decode query string',
    'read encoded link',
    'url unescape',
    '%20 to space',
  ],
  faq: [
    {
      q: 'Why are some sequences still showing after decoding?',
      a: 'They are not valid percent-encoding: a % not followed by two hexadecimal digits, or bytes that do not form UTF-8, which happens when text was encoded in an older character set such as Latin-1. They are kept so that nothing is lost, and the note says where the first one is.',
    },
    {
      q: 'Should + turn into a space?',
      a: 'Only in query strings and form data, where browsers write a space as +. In a path or anywhere else a + is a real plus sign, so the option is off until you turn it on.',
    },
    {
      q: 'Can I encode text here too?',
      a: 'Yes. Switch Direction to Encode, or press the swap button to send the decoded text back the other way. This page just opens ready to decode.',
    },
  ],
  accepts: {
    kinds: ['textual'],
    maxFiles: 1,
    action: 'Decode URL',
    intent: 'convert',
    relevance: 20,
    text: ['url'],
  },
  produces: { kinds: ['text/plain'] },
  preset: { of: 'code/url-encoder', values: { mode: 'decode' } },
});
