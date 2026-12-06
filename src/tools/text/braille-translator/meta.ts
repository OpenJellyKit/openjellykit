import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'braille-translator',
  category: 'text',
  title: 'Braille Translator',
  description:
    'Turn English text into uncontracted (grade 1) Unified English Braille as Unicode cells, and read those cells back.',
  intro:
    'Type or paste English text and see it as Braille cells, letter for letter, with the signs for capitals, numbers and punctuation from Unified English Braille. The result is ordinary Unicode text, so it can be copied into a document, a message or a label design.\n\nSwitch the direction to read uncontracted Braille back into print. This is grade 1 Braille only: the contractions of grade 2, used in most published Braille, are not applied or understood, so check any Braille meant for a reader with a qualified transcriber.',
  keywords: [
    'braille',
    'grade 1 braille',
    'uncontracted braille',
    'unified english braille',
    'ueb',
    'braille alphabet',
    'braille to english',
    'unicode braille',
    'blind',
  ],
  related: [
    'text/morse-code-translator',
    'text/nato-phonetic-alphabet',
    'text/classical-ciphers',
    'text/remove-diacritics',
    'code/text-to-binary',
  ],
  howItWorks: [
    'Each letter becomes its six-dot Braille cell. A capital gets the capital sign (dot 6) before it, and a word of two or more letters in capitals gets the capitalised-word sign once instead.',
    'Numbers start with the number sign (dots 3456) and use the cells for a to j as 1 to 0. A full stop or comma inside a number stays part of it, and a letter a to j straight after a number is preceded by the grade 1 sign so it is not read as a digit.',
    'Punctuation uses the Unified English Braille signs. The question mark and the opening quotation mark share a cell, so reading back takes it as a quotation mark at the start of a word and a question mark elsewhere.',
    'Accented letters are written as their plain letter, and characters with no grade 1 sign, such as € or letters of other scripts, are kept as written and listed under the result.',
  ],
  faq: [
    {
      q: 'What is the difference between grade 1 and grade 2 Braille?',
      a: 'Grade 1 spells every word letter by letter. Grade 2 adds a large set of contractions, signs that stand for whole words or groups of letters such as “and” or “ing”, and is what most books and signs use. This tool writes and reads grade 1 only.',
    },
    {
      q: 'Can I print or emboss the result?',
      a: 'The result is Unicode Braille patterns, which show as dots on screen and in most fonts. An embosser usually needs its own file format or Braille translation software, so treat this output as a visual aid, not embosser input.',
    },
    {
      q: 'Why do quotation marks come back as straight quotes?',
      a: 'Braille uses the same opening and closing signs for curly and straight double quotes, so reading back cannot tell which was meant and writes straight quotes. For the same reason a curly apostrophe comes back straight, and an en dash comes back as an em dash.',
    },
    {
      q: 'Is there a size limit?',
      a: 'The tool takes up to 1 MB of text and translates it as you type.',
    },
  ],
  accepts: {
    kinds: ['text/plain'],
    maxFiles: 1,
    action: 'Convert to Braille',
    intent: 'convert',
    relevance: 10,
  },
  produces: { kinds: ['text/plain'] },
  limits: { maxTextBytes: 1024 * 1024 },
});
