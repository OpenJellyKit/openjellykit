import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'markdown-link-extractor',
  category: 'text',
  title: 'Markdown Link Extractor',
  description:
    'List every link, image and reference-style link in a Markdown document, with its text, target and title, as a table or CSV.',
  intro:
    'Paste Markdown or open a .md file to see every link and image it contains in one table: inline links, reference links resolved to their definitions, autolinks and bare web addresses, and images, including badges wrapped in links.\n\nUse it to audit a README before a release, collect the sources cited in notes, or find reference definitions that nothing uses any more. The whole list can be copied as CSV for a spreadsheet.',
  keywords: [
    'extract links',
    'list urls',
    'readme links',
    'image links',
    'reference links',
    'link audit',
    'href',
    'csv',
    'md',
    'unused definitions',
  ],
  related: [
    'text/extract-urls',
    'text/markdown-toc-generator',
    'text/markdown-formatter',
    'text/markdown-preview',
    'text/markdown-to-html',
  ],
  howItWorks: [
    'The document is parsed as GitHub-flavoured Markdown, so links in lists, quotes, tables and headings are found, and anything inside code is ignored.',
    'Reference links such as [text][label] are matched to their definitions the way Markdown does: ignoring case and extra spaces, with the first definition of a label winning.',
    'Each definition is listed with how many times it is used, so a definition used zero times stands out.',
  ],
  faq: [
    {
      q: 'Does it check whether the links work?',
      a: 'No. Nothing is sent anywhere: the tool reads the document on your device and lists the targets exactly as written. It cannot tell whether an address still answers.',
    },
    {
      q: 'Are HTML links such as <a href> included?',
      a: 'No. Only Markdown syntax is read. Links and images written as raw HTML tags are skipped.',
    },
    {
      q: 'Why is a reference link missing from the list?',
      a: 'If [text][label] has no matching definition, Markdown treats it as plain text, not a link, so it is not listed. Check the label is spelled the same in both places.',
    },
    {
      q: 'How big a document can it read?',
      a: 'Up to 2 MB of text or a 2 MB file. The table shows the first 500 rows; the CSV holds them all.',
    },
  ],
  accepts: {
    kinds: ['text/markdown'],
    maxFiles: 1,
    action: 'List links',
    intent: 'extract',
    relevance: 25,
  },
  limits: { maxTextBytes: 2 * 1024 * 1024, maxInputBytes: 2 * 1024 * 1024 },
});
