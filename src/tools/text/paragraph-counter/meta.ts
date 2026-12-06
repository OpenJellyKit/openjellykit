import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'paragraph-counter',
  category: 'text',
  title: 'Paragraph Counter',
  description:
    'Count the paragraphs in a piece of writing and see how many words and sentences each one holds, with the average and the longest shown.',
  intro:
    'Long paragraphs are hard to read on a screen. Paste an essay, an article or a chapter to count its paragraphs and get a table of every one, numbered, with its words, its sentences and its opening words so you can find it again.\n\nThe average and the longest paragraph are shown at the top, which makes it quick to spot the block of text that needs breaking up.',
  keywords: [
    'count paragraphs',
    'number of paragraphs',
    'paragraph length',
    'words per paragraph',
    'essay structure',
    'long paragraphs',
  ],
  faq: [
    {
      q: 'What counts as a new paragraph?',
      a: 'A blank line. Text separated by one or more empty lines is a new paragraph; a single line break inside a block is not. This matches Markdown and most plain-text writing.',
    },
    {
      q: 'How long should a paragraph be?',
      a: 'For reading on a screen, many style guides suggest staying under about 100 to 150 words, or three to five sentences. Treat that as a guide, not a rule.',
    },
    {
      q: 'Is there a limit on how many paragraphs it lists?',
      a: 'The counts cover the whole text. The table lists the first 300 paragraphs and says so when there are more.',
    },
  ],
  accepts: {
    kinds: ['text/plain', 'text/markdown'],
    maxFiles: 1,
    action: 'Count paragraphs',
    intent: 'inspect',
    relevance: 10,
  },
  preset: { of: 'text/text-analyzer', values: { report: 'paragraphs' } },
});
