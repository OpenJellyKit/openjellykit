import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'kebab-case',
  category: 'text',
  title: 'Kebab Case Converter',
  description:
    'Join words with hyphens in lowercase kebab-case, the form used by CSS classes, HTML attributes and file names.',
  intro:
    'CSS class names, custom HTML elements, command-line flags and many file names are written in kebab-case: lowercase words joined by hyphens. Paste "Primary Button Large" or primaryButtonLarge and get primary-button-large.\n\nEach line is converted on its own. Accented letters are kept rather than replaced; if the result is going into a web address, the slug generator is the better choice, because it also turns accents into plain letters and trims length.',
  keywords: [
    'kebab',
    'hyphen case',
    'dash case',
    'css class name',
    'lisp case',
    'spinal case',
    'camel to kebab',
    'hyphenate words',
  ],
  faq: [
    {
      q: 'How is this different from a URL slug?',
      a: 'kebab-case keeps every letter as it is apart from its case, including accents and non-Latin letters. A slug for a web address usually wants plain ASCII, which the slug generator produces by removing accents and other marks.',
    },
    {
      q: 'Does it split camelCase and PascalCase names?',
      a: 'Yes. A new word starts at each change from a small letter to a capital, so "backgroundColor" becomes background-color, which is handy for moving style names from JavaScript to CSS.',
    },
    {
      q: 'What happens to punctuation?',
      a: 'It is treated as a word break and collapsed with any spaces around it into a single hyphen. Apostrophes are removed without a break, so "don’t stop" becomes dont-stop.',
    },
  ],
  accepts: {
    kinds: ['text/plain'],
    maxFiles: 1,
    action: 'Convert to kebab-case',
    intent: 'edit',
    relevance: 25,
  },
  produces: { kinds: ['text/plain'] },
  preset: { of: 'text/case-converter', values: { style: 'kebab' } },
});
