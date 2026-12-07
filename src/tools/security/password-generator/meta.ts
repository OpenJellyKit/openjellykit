import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'password-generator',
  category: 'security',
  title: 'Password Generator',
  description:
    'Generate strong random passwords with the length and character types you choose, drawn from the browser’s cryptographic random source.',
  intro:
    'Create passwords that are genuinely random, drawn from the browser’s cryptographic random number generator rather than a predictable formula. Set the length, choose which kinds of characters to include, and leave out look-alike characters if the password will ever be read aloud or typed by hand.\n\nNothing is transmitted or saved. The password exists only on this page until you copy it.',
  keywords: [
    'password',
    'random password',
    'strong password',
    'secure password',
    'passcode',
    'passphrase',
    'password strength',
    'entropy',
    'credentials',
    'generate password',
  ],
  related: [
    'security/hash-generator',
    'code/uuid-generator',
    'security/passphrase-generator',
    'code/base64',
  ],
  howItWorks: [
    'Each character is chosen with crypto.getRandomValues, using rejection sampling so every character in the set is exactly equally likely.',
    'At least one character from each selected type is guaranteed, then the result is shuffled so their positions are unpredictable.',
    'Strength is reported as entropy in bits, with an offline cracking-time estimate calculated directly from that entropy against a slow-hash attack (10,000 guesses per second).',
  ],
  faq: [
    {
      q: 'How long should a password be?',
      a: 'For an account protected by a password manager, 16 to 24 random characters is far more than enough. For anything you must type regularly, a longer passphrase of ordinary words is easier to live with.',
    },
    {
      q: 'Can this site see the passwords it generates?',
      a: 'No. They are created by your browser on your device. There is no server call, no logging and no storage, which you can confirm by going offline before generating.',
    },
    {
      q: 'What are ambiguous characters?',
      a: 'Characters that are easily confused in many fonts: capital I, lowercase l, the digit 1, capital O, lowercase o and the digit 0. Excluding them slightly reduces strength but prevents mistakes when copying by hand.',
    },
  ],
});
