import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'rot13',
  category: 'text',
  title: 'ROT13 and Caesar Cipher',
  description:
    'Scramble or unscramble text with ROT13, a Caesar shift of any size from 1 to 25, or ROT47 for letters, digits and symbols.',
  intro:
    'ROT13 turns each letter thirteen places along the alphabet, so running it twice gives back the original. It is the traditional way to hide a spoiler, a puzzle answer or a punchline in plain sight. Paste text and the rotated version appears as you type.\n\nChoose Caesar shift to rotate by any number from 1 to 25 and decode it again, or ROT47 to scramble digits and punctuation as well as letters. None of these is encryption: anyone can reverse them in seconds, so never use them to protect anything private.',
  keywords: [
    'rot-13',
    'rot47',
    'rot5',
    'rot18',
    'shift cipher',
    'caesar shift',
    'decode spoiler',
    'letter rotation',
    'substitution cipher',
    'puzzle cipher',
  ],
  related: [
    'text/morse-code-translator',
    'code/base64',
    'code/text-to-binary',
    'security/encrypt-text',
    'text/case-converter',
  ],
  howItWorks: [
    'ROT13 and Caesar shifts move only the 26 unaccented Latin letters, A to Z and a to z, keeping upper and lower case. Everything else, including accented letters, other scripts, digits and emoji, is copied unchanged.',
    'With "Rotate digits too", ROT13 also turns 0 to 9 by five places, so the whole thing still undoes itself when run twice.',
    'ROT47 rotates all 94 visible ASCII characters from ! to ~ by 47 places. Spaces, line breaks and anything outside ASCII are kept as they are.',
    'A Caesar shift is decoded by shifting the same number of places back; the swap button flips the direction for you.',
  ],
  faq: [
    {
      q: 'Is ROT13 a safe way to hide a password or a message?',
      a: 'No. It has no key, and anyone who recognises it can reverse it instantly. It is meant for hiding spoilers and answers from a casual glance. For real secrecy use proper encryption.',
    },
    {
      q: 'How do I decode ROT13 text?',
      a: 'Paste it in and the result is the decoded text. ROT13 is its own inverse, so the same setting both encodes and decodes. The same is true of ROT47.',
    },
    {
      q: 'I have a Caesar-shifted message but do not know the shift. What can I do?',
      a: 'Choose Caesar shift, set Direction to Decode and step the shift from 1 to 25 with the arrow keys. With only 25 possibilities, the readable one usually stands out at once.',
    },
    {
      q: 'Why are my accented letters not changed?',
      a: 'The classic ciphers are defined on the 26 letters of the basic Latin alphabet. Letters such as é or ß, and other scripts, are left as they are so the text can always be turned back exactly.',
    },
  ],
  accepts: {
    kinds: ['text/plain'],
    maxFiles: 1,
    action: 'Apply ROT13',
    intent: 'convert',
    relevance: 15,
  },
  produces: { kinds: ['text/plain'] },
  limits: { maxTextBytes: 5 * 1024 * 1024 },
});
