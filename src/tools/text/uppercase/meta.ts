import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'uppercase',
  category: 'text',
  title: 'Uppercase Converter',
  description:
    'Turn any text into capital letters at once, following Unicode rules for accented and non-Latin letters.',
  intro:
    'Paste a heading, a label or a whole document and every letter comes back as a capital, with spaces, punctuation, digits and line breaks exactly where they were. Useful for signage, form fields that demand block capitals, or a word you want to stand out.\n\nThe conversion follows Unicode rather than a simple A to Z table, so é becomes É, ж becomes Ж and the German ß becomes SS. Letters whose capital depends on language, such as the Turkish dotted i, follow the language your browser is set to.',
  keywords: [
    'all caps',
    'capital letters',
    'block capitals',
    'caps lock text',
    'upper case',
    'make text uppercase',
    'capitalize all',
    'shout text',
  ],
  faq: [
    {
      q: 'Why did my text get longer?',
      a: 'A few letters have no single capital. The German ß becomes SS and ligatures such as ﬁ become FI, so the result can have more characters than you pasted. Nothing else is added or removed.',
    },
    {
      q: 'How is the Turkish letter i handled?',
      a: 'The conversion uses the language your browser is set to. With Turkish or Azerbaijani selected, i becomes the dotted İ; otherwise it becomes the ordinary I.',
    },
    {
      q: 'Can I switch to another style without leaving the page?',
      a: 'Yes. This page is the case converter opened on UPPERCASE; the Convert to menu offers lowercase, Title Case, sentence case and the programming styles on the same text.',
    },
  ],
  accepts: {
    kinds: ['text/plain'],
    maxFiles: 1,
    action: 'Convert to uppercase',
    intent: 'edit',
    relevance: 25,
  },
  produces: { kinds: ['text/plain'] },
  preset: { of: 'text/case-converter', values: { style: 'upper' } },
});
