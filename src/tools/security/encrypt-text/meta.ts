import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'encrypt-text',
  category: 'security',
  title: 'Encrypt Text With a Password',
  description:
    'Lock a message with a password using AES-256-GCM and get a block of text you can paste anywhere; the same page decrypts it again.',
  intro:
    'Type a message and a password, and get back one line of Base64 that only someone with the password can turn back into the message. Paste it into an email, a chat or a note; send the password some other way.\n\nThe same page decrypts: switch the direction, paste the block and enter the password. Any change to the block, even one character, is detected and refused rather than producing altered text.',
  keywords: [
    'aes',
    'aes-256',
    'password protect text',
    'secret message',
    'cipher',
    'lock message',
    'encode with password',
    'pbkdf2',
  ],
  related: [
    'security/decrypt-text',
    'security/encrypt-file',
    'security/passphrase-generator',
    'security/password-generator',
    'security/hash-generator',
  ],
  howItWorks: [
    'Your password is stretched into a 256-bit key with PBKDF2-HMAC-SHA256 over 600,000 rounds and a random 16-byte salt, which makes guessing passwords slow for an attacker.',
    'The message is encrypted with AES-256-GCM by your browser’s built-in Web Crypto. GCM also seals it with a tag, so tampering or a wrong password is detected instead of producing garbage.',
    'The result starts with a short header (format version, rounds, salt and nonce) followed by the sealed data, all written as standard Base64. Nothing else is needed to decrypt it except the password.',
    'Your password is turned into Unicode normal form C first, so the same password typed on a phone or a computer gives the same key.',
  ],
  faq: [
    {
      q: 'What happens if I forget the password?',
      a: 'The text is lost. There is no back door and no reset: the password is not stored anywhere, and without it the data cannot be decrypted. Use a long passphrase you can remember, or keep it in a password manager.',
    },
    {
      q: 'Why is the result different every time?',
      a: 'Each encryption uses a fresh random nonce, and a fresh salt whenever the password changes. That is deliberate: two identical messages never produce the same block, so nobody can tell they match. Every version decrypts to the same text.',
    },
    {
      q: 'Is my message sent anywhere?',
      a: 'No. Encryption and decryption run in your browser with Web Crypto. The message and the password stay on your device and are forgotten when you close the page.',
    },
    {
      q: 'How much text can it encrypt?',
      a: 'Up to 3 MB of text. Larger content belongs in a file: the file encryption tool handles files of any type and uses the same format.',
    },
    {
      q: 'Can other programs decrypt it?',
      a: 'Not as is. The format is built only from standard pieces (PBKDF2-SHA256, AES-256-GCM, Base64), so a short script could read it, but no common program recognises it. Decrypt it here, offline if you like.',
    },
  ],
  accepts: {
    kinds: ['text/plain'],
    maxFiles: 1,
    action: 'Encrypt with a password',
    intent: 'protect',
    relevance: 20,
  },
  produces: { kinds: ['text/plain'] },
  limits: { maxTextBytes: 4 * 1024 * 1024 },
});
