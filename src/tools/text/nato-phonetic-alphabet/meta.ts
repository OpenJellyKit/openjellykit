import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'nato-phonetic-alphabet',
  category: 'text',
  title: 'NATO Phonetic Alphabet Converter',
  description:
    'Spell out names, codes and references with the NATO phonetic alphabet, from Alfa to Zulu, and read code words back.',
  intro:
    'Type a booking reference, a postcode or a surname and get it spelled out as Alfa, Bravo, Charlie, ready to read over the phone or the radio without letters being misheard. Words are separated by a slash and line breaks are kept.\n\nSwitch the direction to turn code words back into letters and digits. Common variant spellings such as Alpha, Juliet and Whisky are understood, as are the radio digits Tree, Fower, Fife and Niner.',
  keywords: [
    'nato alphabet',
    'phonetic alphabet',
    'spelling alphabet',
    'alpha bravo charlie',
    'icao alphabet',
    'radio alphabet',
    'spell my name',
    'military alphabet',
    'call sign',
  ],
  related: [
    'text/morse-code-translator',
    'text/braille-translator',
    'text/classical-ciphers',
    'text/case-converter',
    'text/rot13',
  ],
  howItWorks: [
    'Each letter A to Z becomes its code word from the international radiotelephony spelling alphabet used by ICAO, ITU and NATO, with the official spellings Alfa and Juliett.',
    'Digits become Zero to Nine, or with the Radio setting the ICAO pronunciations Tree, Fower, Fife and Niner. Punctuation stays as written between the code words.',
    'Letters with accents are spelled as their plain letter, and characters with no code word, such as letters of other scripts, are kept as written and listed under the result.',
    'Reading back, each word is matched without regard to case or punctuation, a slash starts a new word, and anything unrecognised is shown as � and listed.',
  ],
  faq: [
    {
      q: 'Why is it Alfa and Juliett rather than Alpha and Juliet?',
      a: 'Those are the official ICAO spellings, chosen so that speakers of languages where “ph” or a single final “t” is pronounced differently still say them correctly. Reading back, both spellings are accepted.',
    },
    {
      q: 'What are Tree, Fower, Fife and Niner?',
      a: 'They are how aviation and military radio operators pronounce 3, 4, 5 and 9, to keep them distinct over a noisy channel. Choose the Radio setting under Digits to use them; the plain setting writes Three, Four, Five and Nine.',
    },
    {
      q: 'What happens to characters that have no code word?',
      a: 'Accented letters such as ü or é are spelled as their plain letter. Punctuation and emoji are kept as they are. Letters of other scripts are kept as written too, and a note under the result lists them so nothing goes missing without notice.',
    },
    {
      q: 'Is there a size limit?',
      a: 'The tool takes up to 1 MB of text, far more than anyone would read aloud.',
    },
  ],
  accepts: {
    kinds: ['text/plain'],
    maxFiles: 1,
    action: 'Spell out',
    intent: 'convert',
    relevance: 10,
  },
  produces: { kinds: ['text/plain'] },
  limits: { maxTextBytes: 1024 * 1024 },
});
