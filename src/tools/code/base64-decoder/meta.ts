import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'base64-decoder',
  category: 'code',
  title: 'Base64 Decoder',
  description:
    'Paste a Base64 or Base64URL string and read what it says, even with line breaks or missing padding; binary results are shown as hex.',
  intro:
    'Something handed you a block of letters, digits, plus signs and slashes: a value from a config file, the body of an email, a section of a token. Paste it here to see the text behind it. Line breaks and spaces are skipped, the - and _ of the URL-safe alphabet are understood, and a string that lost its trailing = signs still decodes.\n\nWhen the result is not text at all, you get the raw bytes in hexadecimal and a note saying so, which is usually the sign that the string stands for a file or a key.',
  keywords: [
    'decode base64',
    'base64 to text',
    'base64url decode',
    'unbase64',
    'atob',
    'read base64',
    'base64 string',
    'decode token',
  ],
  faq: [
    {
      q: 'Why does it say my string is not valid Base64?',
      a: 'It contains a character outside the alphabet, has = signs somewhere other than the end, or is one character short of a length any encoder could produce. The message names which, so check for text copied along with the string by accident.',
    },
    {
      q: 'Can it decode a string that has been wrapped over several lines?',
      a: 'Yes. Spaces, tabs and line breaks are removed before decoding, so the 64 or 76 character lines found in certificates and email source can be pasted as they are.',
    },
    {
      q: 'Can I turn text into Base64 here as well?',
      a: 'Yes. Switch Direction to Encode, or use the swap button to send the decoded result back the other way. This page simply opens with decoding selected.',
    },
  ],
  accepts: {
    kinds: ['text/plain'],
    maxFiles: 1,
    action: 'Decode Base64',
    intent: 'convert',
    relevance: 20,
    boostWhen: ['looksBase64'],
    text: ['base64'],
  },
  produces: { kinds: ['text/plain'] },
  preset: { of: 'code/base64', values: { mode: 'decode' } },
});
