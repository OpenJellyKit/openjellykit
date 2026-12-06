import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'markdown-diff',
  category: 'text',
  title: 'Markdown Diff',
  description:
    'Compare two versions of a Markdown document line by line, or see the changes in the rendered page, block by block.',
  intro:
    'Paste or open two versions of a README, a changelog, documentation or notes and see exactly what changed. The source view lists every line with a + or - in front of what was added or removed. The rendered view shows the document as it reads, with each changed paragraph, list, table or code block marked Removed or Added.\n\nUse the rendered view to review wording with people who do not read Markdown, and the source view when every character counts.',
  keywords: [
    'compare markdown',
    'md diff',
    'readme changes',
    'document comparison',
    'changelog diff',
    'rendered diff',
  ],
  related: [
    'text/text-diff',
    'text/markdown-editor',
    'text/markdown-preview',
    'text/markdown-to-html',
    'text/markdown-formatter',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Source lines: both texts are split into lines and compared with the diff library. Windows and Unix line endings and a missing final newline do not count as changes.',
    'Rendered: each document is split into its top-level blocks (headings, paragraphs, lists, tables, code blocks), the blocks are compared, and every block is rendered on its own and cleaned before it is shown.',
    'Ignoring whitespace compares lines or blocks by their words alone, so re-wrapped or re-indented text is not reported as changed.',
    'The comparison runs in the background, so typing stays responsive even for long documents.',
  ],
  faq: [
    {
      q: 'Why is a whole paragraph marked when I changed one word?',
      a: 'The rendered view compares whole blocks, so a changed paragraph appears twice: the old one marked Removed and the new one marked Added. Switch to Source lines to see the change down to the line.',
    },
    {
      q: 'Why does a reference-style link not work in the rendered view?',
      a: 'Each block is rendered on its own, so a link written as [text][ref] whose definition sits in another block is shown as plain text there. The source view is not affected.',
    },
    {
      q: 'How large can the documents be?',
      a: 'Each side takes up to 1 MB of text. Both stay in your browser; nothing is uploaded.',
    },
  ],
  accepts: {
    kinds: ['text/markdown'],
    minFiles: 2,
    maxFiles: 2,
    action: 'Compare',
    intent: 'inspect',
    relevance: 45,
  },
  limits: { maxTextBytes: 1024 * 1024 },
});
