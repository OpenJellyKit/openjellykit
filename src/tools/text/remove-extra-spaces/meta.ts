import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'remove-extra-spaces',
  category: 'text',
  title: 'Remove Extra Spaces',
  description:
    'Turn double spaces, tabs and runs of blank characters inside each line into a single space, leaving every line break where it was.',
  intro:
    'Text from PDFs, scanned documents and justified layouts is full of double spaces and stray tabs between words. This reduces every run of spaces and tabs to one ordinary space, line by line, so the words read and search normally again.\n\nLine breaks are left in place. Non-breaking and full-width spaces count as spaces too, and become ordinary ones.',
  keywords: [
    'double spaces',
    'multiple spaces',
    'collapse spaces',
    'squeeze whitespace',
    'tabs to spaces',
    'single space',
  ],
  faq: [
    {
      q: 'Does it join lines together?',
      a: 'No. It works inside each line only, so paragraphs and lists keep their line breaks. Turn on "Remove empty lines" to also drop blank lines.',
    },
    {
      q: 'What happens to indentation?',
      a: 'Leading spaces are collapsed to one space as well. Turn on "Trim each line" to remove them completely.',
    },
  ],
  accepts: {
    kinds: ['textual'],
    maxFiles: 1,
    action: 'Collapse spaces',
    intent: 'edit',
    relevance: 20,
  },
  produces: { kinds: ['text/plain'] },
  preset: {
    of: 'text/text-cleaner',
    values: { collapseSpaces: true, stripInvisible: false, trimLines: false, removeEmpty: false },
  },
});
