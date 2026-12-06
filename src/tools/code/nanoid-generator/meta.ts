import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'nanoid-generator',
  category: 'code',
  title: 'Nano ID Generator',
  description:
    'Make short, URL-safe random IDs of any length and alphabet, and see how many you can make before a repeat becomes likely, with the odds spelled out.',
  intro:
    'Generate compact random identifiers in the style of Nano ID: 21 characters from a 64-character URL-safe alphabet by default, which carries about as much randomness as a UUID in far fewer characters. Change the length, pick another alphabet, or type your own.\n\nUnder a single ID you see what your choices mean: the bits of randomness, how many IDs you could make before a repeat reaches a 1% chance, and the odds of a repeat among a million or a billion.',
  keywords: [
    'nanoid',
    'nano id',
    'short id',
    'random id',
    'unique id',
    'url safe id',
    'slug id',
    'collision probability',
    'custom alphabet',
  ],
  related: [
    'code/uuid-generator',
    'security/password-generator',
    'security/random-string-generator',
  ],
  howItWorks: [
    'Each character is picked with crypto.getRandomValues, the browser’s cryptographic generator. Draws that would favour some characters are thrown away and redrawn, so every character is equally likely.',
    'The randomness of one ID is its length times log₂ of the alphabet size: 21 characters from 64 give 126 bits.',
    'Repeat odds come from the birthday problem. Small ID spaces are counted exactly; large ones use the standard estimate, which is accurate to far more digits than shown.',
  ],
  faq: [
    {
      q: 'Are these the same as IDs from the nanoid package?',
      a: 'They follow the same idea and the same default alphabet and length, and draw from the same kind of secure random source. Any ID shown here is a valid Nano ID, but this tool does not run that package.',
    },
    {
      q: 'How long should my IDs be?',
      a: 'Enough that the 1% figure is far beyond the number of IDs you will ever create. For most databases and links, 21 URL-safe characters is generous; 10 to 12 can be fine for a few thousand records.',
    },
    {
      q: 'Can I use emoji or accented letters in a custom alphabet?',
      a: 'Yes. Each character you type counts once, whatever its length in bytes. A character may appear only once, since a repeat would make it come up more often than the rest.',
    },
    {
      q: 'Why do the collision odds disappear when I generate several IDs?',
      a: 'They are shown under a single ID. Set the count back to 1 to see them; they depend only on the length and alphabet, not on how many you generate at once.',
    },
  ],
});
