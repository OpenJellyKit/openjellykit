import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'markdown-editor',
  category: 'text',
  title: 'Markdown Editor',
  description:
    'Write Markdown with a formatting toolbar and a live, safe preview side by side, then save it as .md or as a styled .html page.',
  intro:
    'Write or paste Markdown on the left and watch it render on the right as you type. The toolbar and keyboard shortcuts add headings, bold, italic, links, lists, task lists, code blocks and tables, so you do not have to remember the syntax.\n\nGitHub Flavored Markdown is on by default. Open a .md or .txt file to carry on with it, and save your work as Markdown or as a complete HTML page with a light, readable style.\n\nNothing is kept between visits: the text lives only in this tab, and the page asks before it closes with work you have not saved.',
  keywords: [
    'md editor',
    'markdown writer',
    'live preview',
    'readme editor',
    'gfm editor',
    'write markdown online',
  ],
  related: [
    'text/markdown-preview',
    'text/markdown-to-html',
    'text/html-to-markdown',
    'text/markdown-diff',
    'text/markdown-toc-generator',
    'text/markdown-formatter',
  ],
  howItWorks: [
    'The preview is rendered by the marked library and cleaned by DOMPurify before it is shown, so raw HTML in the Markdown cannot run scripts or restyle the page.',
    'Toolbar buttons work on the selection: inline marks wrap it (press again to remove them), and list, quote and heading buttons apply to every selected line. Ctrl+B, Ctrl+I and Ctrl+K (⌘ on a Mac) do bold, italic and link.',
    'Choose Split, Write or Preview to see both panes, only the source or only the rendered page.',
    'Save .html writes a complete page titled after the first heading, with scripts and other unsafe markup removed.',
  ],
  faq: [
    {
      q: 'Is my text saved if I close the tab?',
      a: 'No. This editor stores nothing, so your writing never sits in the browser after you leave. Use Save .md before you close the page; the browser asks for confirmation if you try to leave with unsaved changes.',
    },
    {
      q: 'Can I undo a toolbar change?',
      a: "Toolbar changes replace the text in one step, so the browser's own undo may not always step back over them. Pressing the same button again with the same selection removes inline marks and list or quote prefixes.",
    },
    {
      q: 'Why are task-list boxes shown as ☑ and ☐?',
      a: "The preview removes form controls along with other unsafe HTML, so a task's state is shown as a symbol with a spoken name instead of a checkbox. The Markdown itself keeps the usual - [ ] and - [x].",
    },
    {
      q: 'How long can a document be?',
      a: 'Up to 2 MB of text, which is several hundred pages. Everything stays on your device.',
    },
  ],
  accepts: {
    kinds: ['text/markdown', 'text/plain'],
    maxFiles: 1,
    action: 'Edit',
    intent: 'edit',
    relevance: 70,
    bestFor: ['text/markdown'],
    text: ['markdown'],
  },
  produces: { kinds: ['text/markdown', 'text/html'] },
  limits: { maxTextBytes: 2 * 1024 * 1024 },
});
