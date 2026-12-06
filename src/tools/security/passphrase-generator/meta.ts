import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'passphrase-generator',
  category: 'security',
  title: 'Passphrase Generator',
  description:
    'Make strong, memorable passphrases from random words, with your choice of separator, capitals and a digit.',
  intro:
    'A passphrase of several random words is as hard to guess as a long jumble of symbols, and far easier to remember and type: think "maple-orbit-velvet-harbor-quill-lantern". This tool picks each word at random from a list of 1,803 common English words written for it, using your browser’s cryptographic random generator.\n\nChoose how many words, what goes between them, the capitalization and whether to add a digit. The strength shown is honest: it assumes the attacker knows the word list and your settings.',
  keywords: [
    'diceware',
    'random words',
    'memorable password',
    'xkcd password',
    'word password',
    'master password',
    'pass phrase',
  ],
  related: [
    'security/password-generator',
    'security/pin-generator',
    'security/encrypt-file',
    'security/encrypt-text',
    'security/hash-generator',
  ],
  howItWorks: [
    'Each word is chosen independently and uniformly from a list of 1,803 words, using crypto.getRandomValues with rejection sampling so that no word is more likely than another.',
    'Entropy is counted from the choices alone: about 10.8 bits per word, plus a little more for the digit and its position. Capitals and separators are applied to every word alike, so they add nothing and are not counted.',
    'The word list is part of this page and loads on first use. Nothing is sent anywhere, and passphrases are not stored.',
  ],
  faq: [
    {
      q: 'How many words should I use?',
      a: 'Six words give about 65 bits, which is strong for most accounts. For a password manager’s master password or disk encryption, use seven or eight words (about 76 to 87 bits).',
    },
    {
      q: 'Why not just use a random password?',
      a: 'Both are fine when they are random. A passphrase is easier to remember and to type on a phone, which matters for the few passwords you cannot keep in a password manager.',
    },
    {
      q: 'Can I pick my own words or change a word I dislike?',
      a: 'Choosing words yourself makes the passphrase weaker, because people pick predictably. If you dislike one, generate a new passphrase rather than swapping a word.',
    },
    {
      q: 'Where does the word list come from?',
      a: 'It was written for this tool: common, concrete English words of three to nine letters, each once. It is shorter than some published lists, so each word adds a little less entropy, which the strength figure already accounts for.',
    },
  ],
});
