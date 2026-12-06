import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'random-name-generator',
  category: 'calc',
  title: 'Random Name Generator',
  description:
    'Make up invented first names, surnames, full names and usernames in bulk for test data, placeholders, characters or sign-up forms.',
  intro:
    'Generate up to 1,000 made-up names at a time: full names, first names on their own, surnames, or usernames with an optional separator and digits. Use them to fill test databases and design mock-ups without real people’s details, to name game characters, or to pick a handle.\n\nThe names are assembled from random syllables and surname endings rather than drawn from a list of real people, so they read like names without belonging to anyone. Copy them or download the list as a text file.',
  keywords: [
    'fake name',
    'username generator',
    'test data',
    'placeholder names',
    'character name',
    'dummy data',
    'made up names',
    'handle ideas',
    'mock data',
  ],
  related: [
    'calc/random-picker',
    'calc/random-number-generator',
    'code/uuid-generator',
    'security/password-generator',
    'calc/dice-roller',
  ],
  howItWorks: [
    'A first name is one to four syllables of a consonant sound and a vowel sound, with an optional ending consonant, chosen at random from small sets of English spellings.',
    'A surname is a shorter root of the same kind, often followed by an ending such as -ton, -field or -worth, the way many English surnames grew from places.',
    'Usernames lowercase the two parts, sometimes shorten the first to an initial, and can add a separator and 2 to 4 digits.',
    'Every choice uses the browser’s cryptographic random generator.',
  ],
  faq: [
    {
      q: 'Are these real people’s names?',
      a: 'No list of real names is used: every name is built from syllables. By chance a result can match a real name or word, so check one before using it for something public.',
    },
    {
      q: 'Can I use the names in test data?',
      a: 'Yes. They avoid copying real personal data into test systems. They are spelled in the Latin alphabet with English-style sounds; if your system must handle accents, other scripts or very long names, add those cases to your tests yourself.',
    },
    {
      q: 'Will a username be available on a site?',
      a: 'The tool cannot check: it makes no network requests. Digits at the end make a free handle more likely.',
    },
    {
      q: 'How many can I make at once?',
      a: 'Up to 1,000 per batch. Generate again for more, or download each batch as a text file.',
    },
  ],
});
