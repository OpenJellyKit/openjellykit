import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'base58-base85-codec',
  category: 'code',
  title: 'Base58, Base62 & Base85 Codec',
  description:
    'Encode and decode Base58 (Bitcoin alphabet), Base62, Ascii85 and Z85, from text or raw hex bytes, in your browser.',
  intro:
    'Some systems need binary data written in a compact alphabet that Base64 does not suit. Base58 drops the characters people misread (0, O, I and l) and is how Bitcoin addresses and many content identifiers are written. Base62 keeps only letters and digits, which is common for short links and database IDs. Ascii85 and Z85 pack every four bytes into five characters, so they are about 7% shorter than Base64.\n\nType or paste text to encode it, or switch to Decode. Encode raw bytes by writing them in hex, and see decoded bytes as hex when they are a key or a hash rather than words.',
  keywords: [
    'base58 encode',
    'base58 decode',
    'bitcoin address',
    'base62',
    'ascii85',
    'z85',
    'zeromq',
    'btoa',
    'short id',
    'binary to text',
  ],
  related: [
    'code/base32-codec',
    'code/base64',
    'code/text-to-hex',
    'code/url-encoder',
    'code/unicode-escape-converter',
  ],
  howItWorks: [
    'Encoding reads your input as UTF-8 text, or as bytes if you choose hex, and writes those bytes in the alphabet you pick.',
    'Base58 and Base62 treat the bytes as one large number and write it in base 58 or 62. Each leading zero byte becomes one leading zero digit, as Bitcoin does, so nothing is lost.',
    'Ascii85 writes each group of four bytes as five characters from ! to u, with z standing for four zero bytes. Z85 does the same with ZeroMQ’s alphabet of printable characters that are safe in source code.',
    'Decoding ignores spaces and line breaks, stops at the first character outside the alphabet and tells you where it is.',
  ],
  faq: [
    {
      q: 'Is this Base58Check, with the checksum Bitcoin addresses carry?',
      a: 'No. This is plain Base58 in the Bitcoin alphabet. Decoding an address gives you the version byte, the payload and the four checksum bytes as they are; the checksum is not verified or added.',
    },
    {
      q: 'Why is Base58 limited to 16 KB?',
      a: 'Base58 and Base62 treat the whole input as one number, so the work grows with the square of its length. They are meant for keys and identifiers. For larger data, Ascii85 and Z85 work in fixed blocks and accept up to 5 MB.',
    },
    {
      q: 'Why does Z85 reject my text?',
      a: 'The ZeroMQ specification only defines Z85 for data whose length is a multiple of four bytes, and this tool follows it rather than inventing padding. Add bytes, or use Ascii85, which handles any length.',
    },
    {
      q: 'Which Base62 alphabet should I choose?',
      a: 'There is no single standard. Many libraries put capitals before small letters (0–9, A–Z, a–z), others the reverse. If a decoded value looks wrong, try the other order.',
    },
  ],
  accepts: {
    kinds: ['textual'],
    maxFiles: 1,
    action: 'Encode as Base58',
    intent: 'convert',
    relevance: 8,
    boostWhen: ['small'],
  },
  produces: { kinds: ['text/plain'] },
  limits: { maxTextBytes: 5 * 1024 * 1024 },
});
