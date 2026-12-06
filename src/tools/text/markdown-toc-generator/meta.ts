import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'markdown-toc-generator',
  category: 'text',
  title: 'Markdown Table of Contents Generator',
  description:
    'Build a nested table of contents from Markdown headings, with anchor links that match the ids GitHub gives them.',
  intro:
    'Paste a README or any long Markdown document and get a ready-made table of contents to paste back at the top. Each entry links to its heading using the same anchor ids GitHub generates, including the numbered ids it gives repeated headings, so the links work on GitHub and on any renderer that follows the same rules.\n\nChoose which heading levels to include, bullets or numbers, and the indent. Headings inside code blocks, HTML comments and front matter are ignored.',
  keywords: [
    'toc',
    'readme',
    'contents',
    'anchor links',
    'heading links',
    'github',
    'outline',
    'index',
    'navigation',
    'md',
    'docs',
  ],
  related: [
    'text/markdown-formatter',
    'text/markdown-preview',
    'text/markdown-link-extractor',
    'text/markdown-editor',
    'text/slug-generator',
  ],
  howItWorks: [
    'The document is parsed as GitHub-flavoured Markdown, so both # headings and underlined (=== and ---) headings are found, and anything in code blocks or HTML is skipped.',
    'Each heading’s visible text becomes its anchor: lower-cased, with punctuation and symbols removed and each space turned into a hyphen. A repeated heading gets -1, -2 and so on, counted across the whole document.',
    'Headings in the chosen range are listed in order. A heading that skips a level (H2 straight to H4) is nested one step, so the list never jumps two indents at once.',
  ],
  faq: [
    {
      q: 'Why does an anchor have two hyphens in a row?',
      a: 'Because GitHub does the same. "Units & measures" loses the ampersand but keeps both spaces, which become hyphens: #units--measures. Matching that exactly is what makes the links work.',
    },
    {
      q: 'Are headings inside quotes or lists included?',
      a: 'No, only headings at the top level of the document are listed. They still count when repeated headings are numbered, as they do on GitHub.',
    },
    {
      q: 'Will the links work outside GitHub?',
      a: 'Wherever the renderer uses GitHub’s rules for heading ids, which many do. Some site generators use their own rules; turn off links if yours does, and add anchors by hand.',
    },
    {
      q: 'Does it insert the table into my document?',
      a: 'No. It produces the list on its own, for you to copy or download and paste where you want it.',
    },
  ],
  accepts: {
    kinds: ['text/markdown'],
    maxFiles: 1,
    action: 'Build contents',
    intent: 'create',
    relevance: 30,
  },
  produces: { kinds: ['text/markdown'] },
  limits: { maxTextBytes: 2 * 1024 * 1024 },
});
