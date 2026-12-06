import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'random-hex-generator',
  category: 'security',
  title: 'Random Hex Generator',
  description:
    'Generate random hexadecimal strings of any length, in lowercase or uppercase, for IDs, salts, nonces and test values.',
  intro:
    'Need a string of hex digits: a 32-character identifier, a salt, a nonce, a fake commit hash for a test? Set the number of hex digits and get one value or hundreds, each digit picked evenly from 0-9 and a-f by your browser’s cryptographic random number generator.\n\nEvery hex digit carries exactly 4 bits, so 32 digits hold 128 bits and 64 digits hold 256. Switch the character set to uppercase hex if your system expects A-F. Values are made on this page and are not sent or kept anywhere.',
  keywords: [
    'hexadecimal',
    'random hex string',
    'hex token',
    'nonce',
    'salt',
    'hex id',
    'random hash',
    '128 bit',
  ],
  faq: [
    {
      q: 'How many hex digits do I need for 128 or 256 bits?',
      a: 'Each hex digit is 4 bits, so 128 bits is 32 digits and 256 bits is 64 digits. An odd number of digits is fine here, though it no longer maps to whole bytes.',
    },
    {
      q: 'Is this the same as random bytes shown in hex?',
      a: 'With an even number of digits, yes: 32 random hex digits carry the same information as 16 random bytes. Use the random bytes generator when you think in bytes or also need Base64.',
    },
    {
      q: 'Can I use these as secret keys?',
      a: 'Yes. The digits come from the browser’s cryptographic generator with no bias, so 64 of them make a sound 256-bit key. Treat the result like a password and do not paste it anywhere public.',
    },
  ],
  preset: { of: 'security/random-string-generator', values: { charset: 'hex', length: 32 } },
});
