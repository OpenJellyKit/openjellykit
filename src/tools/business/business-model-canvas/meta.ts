import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'business-model-canvas',
  category: 'business',
  title: 'Business Model Canvas',
  description:
    'Fill in a business model canvas or lean canvas note by note, then export it as a PNG image, a PDF or Markdown.',
  intro:
    'Lay out how a business works on one page. The nine boxes of the business model canvas run from key partners on the left to customer segments on the right, with costs and revenue underneath; the lean canvas swaps in problem, solution, key metrics, unique value proposition and unfair advantage for early-stage ideas.\n\nAdd short notes to each box, reorder or remove them, and give the board a title. When it is ready, download it as a print-ready PNG or a one-page A4 PDF with selectable text, or as Markdown to paste into a document. Open that Markdown file here later to carry on where you stopped. A SWOT grid is also on hand.',
  keywords: [
    'lean canvas',
    'bmc',
    'business plan',
    'value proposition',
    'customer segments',
    'revenue streams',
    'startup canvas',
    'one page business plan',
    'strategy template',
  ],
  related: [
    'business/swot-analysis',
    'business/saas-metrics-calculator',
    'business/break-even-calculator',
    'business/kanban-board',
    'business/business-name-generator',
  ],
  flags: { heavy: true, needsWorker: true },
  howItWorks: [
    'Each box takes as many short notes as you like, up to 40, which you can move up, move down or remove. Switching between canvases keeps what you wrote on each.',
    'The PNG export draws the board on an A4 landscape page at 300 pixels per inch. The PDF export writes the same page with real text in Liberation Sans, built in a background worker.',
    'Text is made smaller to fit a box; if it still does not fit, the end is cut off in the image and PDF and the tool tells you. The Markdown export always keeps every word.',
    'The board stays in this browser tab only. Nothing is uploaded or stored, so export it as Markdown to keep it.',
  ],
  faq: [
    {
      q: 'What is the difference between the business model canvas and the lean canvas?',
      a: 'The business model canvas describes how an established business creates and delivers value, including partners, activities and resources. The lean canvas replaces those with problem, solution, key metrics and unfair advantage, which suit an idea still being tested.',
    },
    {
      q: 'Is my canvas saved?',
      a: 'No. It lives only in the open tab and is gone when you close it; the page warns you before leaving. Download it as Markdown and open that file here to pick up where you left off.',
    },
    {
      q: 'Can I write in other languages?',
      a: 'Yes in the editor, the Markdown and the PNG image. The PDF uses Liberation Sans, which covers Latin, Greek and Cyrillic; for other scripts it names the characters it cannot write and suggests the PNG.',
    },
    {
      q: 'Why is some of my text cut off in the image?',
      a: 'A box has a fixed size on the page. Text is shrunk to fit first, and only cut off when it is still too long, in which case the tool says how many boxes were affected. Shorter notes work best on a canvas anyway.',
    },
  ],
  accepts: {
    kinds: ['text/markdown'],
    maxFiles: 1,
    action: 'Open as a canvas',
    intent: 'edit',
    relevance: 8,
  },
  produces: { kinds: ['image/png', 'application/pdf', 'text/markdown'] },
  limits: { maxInputBytes: 1024 * 1024, maxTextBytes: 1024 * 1024 },
});
