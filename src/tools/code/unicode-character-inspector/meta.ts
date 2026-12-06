import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'unicode-character-inspector',
  category: 'code',
  title: 'Unicode Character Inspector',
  description:
    'See every character in a text with its code point, name, category, script and bytes, and find invisible or look-alike characters.',
  intro:
    'Paste a string that behaves oddly (a search that never matches, a name that looks right but is not, a line that breaks in the wrong place) and see exactly what it is made of. Every code point is listed with its official Unicode name, general category, script and block, and you can switch to its UTF-8, UTF-16 and UTF-32 bytes or its escapes for HTML, JavaScript, CSS and Python.\n\nThe tool points out what the eye cannot: zero-width and formatting characters, unusual spaces, controls that reorder text, Cyrillic or Greek letters posing as Latin ones, and words that mix scripts, which is how spoofed names and addresses are made. Emoji sequences, flags, combining accents and unpaired surrogates are all taken apart without errors.',
  keywords: [
    'what character is this',
    'unicode lookup',
    'character name',
    'code point',
    'zero width space detector',
    'homoglyph',
    'confusable characters',
    'invisible characters',
    'utf-8 bytes',
    'emoji breakdown',
    'mixed script',
    'unicode block',
  ],
  related: [
    'code/unicode-code-points',
    'code/unicode-escape-converter',
    'code/html-entity-encoder',
    'text/whitespace-visualizer',
    'code/text-to-hex',
    'text/trim-whitespace',
  ],
  howItWorks: [
    'Names, categories, scripts and blocks come from the Unicode Character Database tables, loaded the first time you inspect something and kept for offline use.',
    'Graphemes, the characters a reader sees, are found with your browser’s own text segmentation, so an emoji family or a flag counts as one even though it is several code points.',
    'A word is flagged as mixed-script when its letters belong to scripts that are never written together, such as a Cyrillic а inside a Latin word. Japanese and Korean, which combine scripts, are not flagged.',
    'Look-alikes come from compatibility normalization (fullwidth and mathematical letters) and a short list of Cyrillic, Greek, Armenian and Cherokee letters drawn like ASCII ones.',
  ],
  faq: [
    {
      q: 'Why is the number of characters different from the length my code reports?',
      a: 'JavaScript and Java count UTF-16 units, so an emoji outside the Basic Multilingual Plane counts twice, and a family emoji made of several people joined together counts many times over. The figures at the top give graphemes, code points, UTF-16 units and UTF-8 bytes side by side.',
    },
    {
      q: 'Does it catch every look-alike character?',
      a: 'No. It catches mixed-script words, characters that normalize to ASCII, and a list of the most common Cyrillic, Greek, Armenian and Cherokee substitutes. A word written entirely in one other script, such as all-Cyrillic letters that happen to spell a Latin word, is not flagged, so check the Script column when it matters.',
    },
    {
      q: 'Which version of Unicode does it know?',
      a: 'Unicode 18.0. A character added in a later version is shown as unassigned, and the tool says so, rather than being given a wrong name.',
    },
    {
      q: 'Are zero-width joiners in emoji reported as hidden characters?',
      a: 'No. Joiners and variation selectors that are part of an emoji sequence, or that shape a non-Latin script, are labelled as part of a sequence. The same joiner between two Latin letters is reported, because it has no purpose there.',
    },
    {
      q: 'How much text can it take?',
      a: 'Up to 64 KB. The counts cover all of it; the table lists the first 1,000 rows.',
    },
  ],
  accepts: {
    kinds: ['textual'],
    maxFiles: 1,
    action: 'Inspect characters',
    intent: 'inspect',
    relevance: 10,
  },
  limits: { maxTextBytes: 64 * 1024, maxInputBytes: 64 * 1024 },
});
