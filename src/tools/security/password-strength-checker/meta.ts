import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'password-strength-checker',
  category: 'security',
  title: 'Password Strength Checker',
  description:
    'See how long a password would take to guess, and which words, dates or keyboard patterns make it weak.',
  intro:
    'Rules like “one capital, one digit, one symbol” say little about how hard a password is to guess. This checker estimates it the way an attacker would: by looking for common passwords, dictionary words, names, dates, keyboard runs and repetition, and counting the guesses needed to get past them.\n\nYou see a score from 0 to 4, the time to guess under four attack speeds, the parts that gave the password away, and suggestions. The check runs entirely on this page: the password is never sent anywhere or stored.',
  keywords: [
    'password checker',
    'how secure is my password',
    'password tester',
    'crack time',
    'time to crack',
    'zxcvbn',
    'entropy',
    'password meter',
    'weak password',
  ],
  related: [
    'security/password-generator',
    'security/passphrase-generator',
    'security/bcrypt-generator',
    'security/hash-identifier',
  ],
  flags: { heavy: true },
  howItWorks: [
    'The password is split into the parts an attacker would guess first: entries from lists of common passwords, English words and names, keyboard paths such as qwerty, sequences, repeats, dates and recent years. Whatever is left is counted as random characters.',
    'The cheapest way to combine those parts gives the number of guesses needed, and the score from 0 to 4 follows from it.',
    'Guesses are turned into time at four speeds: an online login that limits attempts, one that does not, and offline attacks on a slow hash such as bcrypt and a fast one such as MD5.',
    'The word lists, about a megabyte, come from this site and are loaded when you check your first password. They are saved for offline use like the rest of the page.',
  ],
  faq: [
    {
      q: 'Is the password I type sent anywhere?',
      a: 'No. The analysis runs in this page, with word lists that live in it. Nothing you type is sent over the network or saved, and the tool works with your connection switched off once it has loaded.',
    },
    {
      q: 'Why is a long password with symbols rated weak?',
      a: 'Because the length comes from something guessable: a common word with a digit and a symbol tacked on, a date, a keyboard row, or one phrase repeated. Attackers try those first, so they add little.',
    },
    {
      q: 'What are the words about me for?',
      a: 'An attacker who targets you will try your name, your email, your pet or your team. Enter them and the checker treats them as already known, so a password built on them is rated as weak as it really is.',
    },
    {
      q: 'How accurate are the times?',
      a: 'They are estimates of the guesses a smart attacker would need, at fixed speeds. Real attackers vary, and a password that has leaked in a breach can be found at once whatever its score. Treat the score as a guide, and use a different password for every site.',
    },
  ],
  limits: { maxTextBytes: 4096 },
});
