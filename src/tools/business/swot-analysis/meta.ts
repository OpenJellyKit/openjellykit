import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'swot-analysis',
  category: 'business',
  title: 'SWOT Analysis Template',
  description:
    'Fill in a strengths, weaknesses, opportunities and threats grid and download it as an image, a PDF or Markdown.',
  intro:
    'A SWOT analysis sorts what you know about a business, product or plan into four boxes: strengths and weaknesses inside your control, opportunities and threats from outside it. Seeing them side by side makes it easier to decide what to build on and what to guard against.\n\nType each point as a separate note in its box, put the most important ones first, and add a title. Then download the grid as a PNG image for slides, a one-page PDF for printing or sharing, or Markdown for a report. Open the Markdown file here again to keep editing.',
  keywords: [
    'swot',
    'swot matrix',
    'strengths weaknesses',
    'opportunities threats',
    'strategic planning',
    'competitive analysis',
    'situation analysis',
    'swot chart',
  ],
  related: [
    'business/business-model-canvas',
    'business/break-even-calculator',
    'business/saas-metrics-calculator',
    'business/kanban-board',
  ],
  faq: [
    {
      q: 'What goes in each box of a SWOT analysis?',
      a: 'Strengths and weaknesses are internal: your skills, assets, costs and gaps. Opportunities and threats are external: the market, competitors, rules and trends. A point that you cannot change usually belongs in the bottom row.',
    },
    {
      q: 'How many points should each box have?',
      a: 'Three to six specific points per box is usually enough. Each box can hold up to 40 notes, and text is shrunk to fit the page in the image and PDF; the tool tells you if anything had to be cut off.',
    },
    {
      q: 'Is my analysis stored or uploaded?',
      a: 'Neither. It stays in this browser tab and disappears when you close it, with a warning before you leave. Download the Markdown file to keep a copy you can reopen here.',
    },
    {
      q: 'Can I switch to a business model canvas?',
      a: 'Yes. The Board control switches between the SWOT grid, the business model canvas and the lean canvas, and each keeps its own notes while you switch.',
    },
  ],
  accepts: {
    kinds: ['text/markdown'],
    maxFiles: 1,
    action: 'Open as a SWOT grid',
    intent: 'edit',
    relevance: 6,
  },
  produces: { kinds: ['image/png', 'application/pdf', 'text/markdown'] },
  preset: { of: 'business/business-model-canvas', values: { template: 'swot' } },
});
