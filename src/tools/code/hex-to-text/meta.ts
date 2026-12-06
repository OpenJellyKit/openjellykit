import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'hex-to-text',
  category: 'code',
  title: 'Hex to Text Converter',
  description:
    'Paste hex bytes from a log, packet capture or source file and read them as UTF-8 text, with broken bytes flagged.',
  intro:
    'Hex dumps turn up everywhere: in network captures, database exports, escaped strings in source code and error messages. Paste the bytes here and read the text they hold. Spaces, commas, colons, new lines and prefixes such as 0x, \\x or % are skipped over, and a solid run like 48656c6c6f is split into byte pairs for you.\n\nThe bytes are decoded as UTF-8, so accented letters, other scripts and emoji come out right. Where the bytes are not valid UTF-8, each broken sequence shows as � and a note gives the position of the first one.',
  keywords: [
    'hex decoder',
    'hex to string',
    'hex to ascii',
    'hexadecimal to text',
    'decode hex',
    'hex dump reader',
    'bytes to text',
    'utf-8 decode',
  ],
  faq: [
    {
      q: 'Does it matter how the hex is spaced or prefixed?',
      a: 'No. 48 65 6c, 48:65:6c, 0x48,0x65,0x6c, \\x48\\x65\\x6c and 48656c all read the same. Only an odd number of digits run together is refused, because the last byte would be incomplete.',
    },
    {
      q: 'Why do I see � in the result?',
      a: 'Those bytes do not form valid UTF-8, often because the data is binary, uses another encoding such as Windows-1252, or was cut off in the middle of a character. The note under the result says where the first bad byte is.',
    },
    {
      q: 'Can I read hex code points such as 1F600 instead of bytes?',
      a: 'Yes. Set "One number per" to Character and each number is read as a Unicode code point rather than a UTF-8 byte.',
    },
  ],
  accepts: {
    kinds: ['textual'],
    maxFiles: 1,
    action: 'Decode hex to text',
    intent: 'convert',
    relevance: 40,
    text: ['hex'],
  },
  produces: { kinds: ['text/plain'] },
  preset: { of: 'code/text-to-hex', values: { mode: 'decode' } },
});
