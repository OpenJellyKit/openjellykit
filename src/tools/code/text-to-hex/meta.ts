import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'text-to-hex',
  category: 'code',
  title: 'Text to Hex Converter',
  description:
    'Turn text into its UTF-8 bytes in hex, binary, octal or decimal, and turn such numbers back into text.',
  intro:
    'Type or paste text and see every UTF-8 byte as a hexadecimal number, with the separator, 0x prefix and letter case you need for code, a protocol log or a bug report. The same tool writes binary, octal and decimal, and can give one number per character (its Unicode code point) instead of one per byte.\n\nSwitch the direction to read numbers back into text. Spaces, commas, colons, 0x, \\x and % prefixes are all understood, and bytes that do not form valid UTF-8 are pointed out rather than silently dropped.',
  keywords: [
    'hexadecimal',
    'hex encode',
    'string to hex',
    'utf-8 bytes',
    'byte values',
    'hex dump',
    'ascii to hex',
    '0x',
    'binary',
    'octal',
    'decimal',
  ],
  related: [
    'code/hex-to-text',
    'code/text-to-binary',
    'code/unicode-code-points',
    'code/base64',
    'code/unicode-escape-converter',
    'code/ascii-table',
  ],
  howItWorks: [
    'Your text is encoded as UTF-8, the encoding used by the web and most files, so plain English letters take one byte and other characters take two to four.',
    'Each byte is written in the base you choose, padded to a fixed width (two hex digits, eight binary digits, three octal digits) so the output can be read back even without separators.',
    'With "One number per: Character" each character becomes its Unicode code point instead, so an emoji is one number rather than four bytes.',
    'Reading numbers back, the tool ignores separators and common prefixes, checks every value, and decodes the bytes as UTF-8, reporting where any invalid sequence starts.',
  ],
  faq: [
    {
      q: 'Why does é turn into two hex numbers?',
      a: 'In UTF-8, characters outside basic ASCII take more than one byte: é is C3 A9 and most emoji take four bytes. Choose "One number per: Character" to get a single code point (E9) per character instead.',
    },
    {
      q: 'What input does the reverse direction accept?',
      a: 'Numbers separated by spaces, commas, colons, dashes or new lines, with or without prefixes such as 0x, \\x or %. Fixed-width hex, binary and octal may also run together, as in 48656c6c6f.',
    },
    {
      q: 'What happens with bytes that are not valid UTF-8?',
      a: 'Each broken sequence is shown as the replacement character � and a note says how many there were and the byte position of the first one, so nothing is hidden.',
    },
    {
      q: 'How much text can it convert?',
      a: 'Up to 1 MB of input. In binary that already becomes about nine million characters of output, which is as much as a text box handles comfortably.',
    },
  ],
  accepts: {
    kinds: ['textual'],
    maxFiles: 1,
    action: 'Show as hex',
    intent: 'convert',
    relevance: 10,
    boostWhen: ['small'],
    text: ['hex'],
  },
  produces: { kinds: ['text/plain'] },
  limits: { maxTextBytes: 1024 * 1024 },
});
