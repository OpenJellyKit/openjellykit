import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'remove-diacritics',
  category: 'text',
  title: 'Remove Diacritics',
  description:
    'Strip accents and diacritics from text, turning é into e and ñ into n while keeping the letters underneath.',
  intro:
    'Turn “Crème brûlée à São Paulo” into “Creme brulee a Sao Paulo” for a file name, a URL, a search index or a system that only takes plain ASCII letters. Accents, cedillas, umlauts, tildes, carons and Vietnamese stacked marks all come off, and letters such as ø, ł, ß and æ can be spelled out as o, l, ss and ae.\n\nOnly accents are touched. Scripts whose vowel signs are part of the letter, such as Hindi or Thai, are left as they are, and the rest of the text keeps its spacing and line breaks.',
  keywords: [
    'remove accents',
    'strip accents',
    'unaccent',
    'ascii folding',
    'accent remover',
    'deaccent',
    'umlaut',
    'normalize letters',
    'latinize',
  ],
  related: [
    'text/transliterator',
    'text/unicode-normalizer',
    'text/slug-generator',
    'text/case-converter',
    'text/smart-quotes-to-straight',
  ],
  howItWorks: [
    'Each letter is split into its base letter and the accent marks attached to it, using the decomposition Unicode defines for it.',
    'Marks from the combining diacritics blocks are dropped, and the letter is put back together. A letter with nothing to drop is returned exactly as it was.',
    'Letters that are not a base plus an accent, such as ø, ł, đ, ß, æ, œ and þ, are replaced by their usual plain spelling when that option is on.',
    'Hebrew points and Arabic short-vowel signs are removed too unless you turn that option off.',
  ],
  faq: [
    {
      q: 'Will it change letters in Russian or Greek?',
      a: 'It removes their accents (ά becomes α, ё becomes е, й becomes и) but keeps the script. To turn Cyrillic or Greek into Latin letters, use the transliterator.',
    },
    {
      q: 'Why is ß turned into ss and not s?',
      a: 'ss is the standard spelling of ß in German when the letter is not available, as in “Strasse”. Turn off the letter replacement option to keep ß, ø, æ and similar letters as they are.',
    },
    {
      q: 'Does it damage text in other scripts?',
      a: 'No. Vowel signs in scripts such as Devanagari, Thai and Bengali are part of the letter, so they are not touched, and emoji, Chinese, Japanese and Korean text pass through unchanged.',
    },
    {
      q: 'How much text can it handle?',
      a: 'Up to 5 MB of text at a time, which is several long books. The text never leaves your browser.',
    },
  ],
  accepts: {
    kinds: ['text/plain', 'text/markdown', 'text/csv'],
    maxFiles: 1,
    action: 'Remove accents',
    intent: 'edit',
    relevance: 20,
  },
  produces: { kinds: ['text/plain'] },
  limits: { maxTextBytes: 5 * 1024 * 1024 },
});
