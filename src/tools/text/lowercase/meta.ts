import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'lowercase',
  category: 'text',
  title: 'Lowercase Converter',
  description:
    'Bring text typed in capitals back to small letters, keeping punctuation, spacing and line breaks as they are.',
  intro:
    'Caps lock was on, a spreadsheet exported everything in capitals, or an email address needs to be compared without case. Paste the text and every capital comes back as a small letter, with nothing else changed.\n\nUnicode case rules are applied, not just A to Z: accented and Cyrillic capitals convert, and a Greek capital sigma at the end of a word becomes the final form ς. Language-specific letters such as the Turkish İ follow the language your browser is set to.',
  keywords: [
    'small letters',
    'lower case',
    'remove caps',
    'undo caps lock',
    'decapitalize',
    'make text lowercase',
    'no capitals',
    'all small',
  ],
  faq: [
    {
      q: 'Will names and acronyms be lowercased too?',
      a: 'Yes. Every capital letter is converted, including proper nouns and acronyms. If you want the first word of each sentence capitalised again, choose Sentence case from the Convert to menu.',
    },
    {
      q: 'Does it handle Greek and other scripts?',
      a: 'Yes. Any script with upper and lower case is converted by Unicode rules, including the Greek final sigma. Scripts without letter case, such as Chinese or Arabic, pass through unchanged.',
    },
    {
      q: 'Is the text sent anywhere?',
      a: 'No. The conversion runs in this page, in your browser, and nothing you paste is uploaded or kept after you close the tab.',
    },
  ],
  accepts: {
    kinds: ['text/plain'],
    maxFiles: 1,
    action: 'Convert to lowercase',
    intent: 'edit',
    relevance: 25,
  },
  produces: { kinds: ['text/plain'] },
  preset: { of: 'text/case-converter', values: { style: 'lower' } },
});
