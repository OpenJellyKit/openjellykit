import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'word-cloud-generator',
  category: 'text',
  title: 'Word Cloud Generator',
  description:
    'Make a word cloud from any text or a word and count list, with common words left out, a choice of shapes, angles and colors, and PNG or SVG download.',
  intro:
    'Paste an article, a speech, open survey answers or a whole book, and the most frequent words are drawn as a cloud, each sized by how often it appears. Common English words such as "the" and "and" are left out by default, and you can leave out words of your own, require a minimum count and choose how many words to show. Already have counts? Paste a list with one word and its count per line.\n\nChoose the shape, how many words turn on their side, the colors, the background and the size of the picture, then shuffle until you like the arrangement. Download it as a PNG image or an SVG file, and read every word with its count in the table under the picture.',
  keywords: [
    'tag cloud',
    'word art',
    'text visualization',
    'word frequency',
    'survey responses',
    'keyword cloud',
    'word collage',
    'svg word cloud',
    'stop words',
    'frequent words',
  ],
  related: [
    'text/word-counter',
    'text/letter-frequency',
    'text/text-analyzer',
    'text/repeated-phrase-finder',
    'text/duplicate-word-finder',
    'text/ascii-art-banner',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Words are found with the browser’s own word segmentation, so text in any script is split correctly, not only text with spaces between words. Capitals are folded, so "Garden" and "garden" count as one word.',
    'Counting runs in a background worker, so pasting a whole book does not freeze the page, and changing an option stops a count that is no longer needed.',
    'Words are placed largest first, each moved along a spiral from near the middle until it touches no other. Ellipse, circle and diamond keep every word wholly inside. A word with no room is tried smaller a few times and, if it then fits, marked as drawn smaller; one that still does not fit is left out and counted.',
    'The arrangement comes from a seed: the same words and options give the same cloud again in the same browser, and Shuffle picks a new seed. Another browser or device measures words with its own fonts, so its cloud can differ.',
    'The SVG is written as text with every word escaped, and uses the fonts already on the device that opens it. No font is embedded or downloaded.',
  ],
  faq: [
    {
      q: 'Which words are left out as common words?',
      a: 'A list of English function words written for this tool and grouped by grammar: articles, pronouns, the forms of "be", "have" and "do", modal verbs, prepositions, conjunctions, determiners such as "each" and "many", a few adverbs such as "not" and "very", and their usual contractions. Words that are as often nouns, verbs or adjectives, such as "like" or "own", are counted. The list is English only. Turn the option off to count every word, or add your own words to leave out.',
    },
    {
      q: 'How do I paste my own counts?',
      a: 'Choose "Word, count list" and write one entry per line, such as "privacy, 12". A tab works in place of the comma, so two columns copied from a spreadsheet paste straight in. The same word on two lines adds up.',
    },
    {
      q: 'Why are some words missing from the picture?',
      a: 'Only the most frequent words up to the number you choose are used, and a word that finds no free space in the shape, even drawn smaller, is left out. The tool counts those and marks them in the table, as it marks a word that only fitted drawn smaller than its count calls for. A smaller largest word or a bigger picture makes room.',
    },
    {
      q: 'Will the SVG look the same on another computer?',
      a: 'Almost. It names the same system fonts as the preview, so a device with different fonts draws slightly wider or narrower words and some may sit closer together. The PNG is exactly what you see.',
    },
    {
      q: 'How much text can it take?',
      a: 'Up to 5 MB of text, enough for several long books, and up to 300 words in the cloud. A list may have up to 100,000 lines.',
    },
  ],
  accepts: {
    kinds: [],
    action: 'Make a word cloud',
    intent: 'create',
    relevance: 45,
    text: ['prose'],
  },
  produces: { kinds: ['image/png', 'image/svg+xml'] },
  limits: { maxTextBytes: 5 * 1024 * 1024 },
});
