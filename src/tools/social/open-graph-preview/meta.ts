import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'open-graph-preview',
  category: 'social',
  title: 'Open Graph Preview',
  description:
    'Paste the HTML of a page and see how its link card may look in a feed, a chat and a search result, with every tag listed.',
  intro:
    'Check how a link will look before you share it. Paste the source of a page, or just its head, or open a saved HTML file, and the tool reads the Open Graph, Twitter card and standard tags, then draws the card in three plain layouts: a post in a feed, a message in a chat app and a search result.\n\nIt also lists every tag it found, shows which tag each part of the card came from, and points out what is missing or likely to go wrong, such as a relative image address or an image too small for a large card. Nothing is fetched: the tool reads only the HTML you give it, so it works for pages that are not published yet.',
  keywords: [
    'og tags',
    'link preview',
    'share preview',
    'twitter card',
    'meta tags checker',
    'og image',
    'social preview',
    'link card',
    'facebook debugger',
    'unfurl',
  ],
  related: [
    'social/meta-tag-generator',
    'social/serp-snippet-preview',
    'social/open-graph-image-maker',
    'social/schema-markup-generator',
    'code/html-formatter',
  ],
  howItWorks: [
    'The HTML is read with the browser’s own parser into an inert document: scripts do not run and nothing it links to is loaded.',
    'Each part of the card is taken from the first tag that has it: og:title, then twitter:title, then the page title; og:description, then twitter:description, then the meta description; og:image, then twitter:image; og:url, then the canonical link.',
    'The large-image layout is used when there is an image and twitter:card is not "summary". The layouts are generic: real networks crop, shorten and style cards in their own ways, and change them over time.',
  ],
  faq: [
    {
      q: 'Why is the image not shown?',
      a: 'Showing it would mean downloading it from another site, and this tool makes no network requests. The grey area shows where the image sits and its usual shape, with the address it points to.',
    },
    {
      q: 'Can I enter a web address instead of pasting HTML?',
      a: 'No. Fetching a page would send a request from your browser to that site, which this tool never does. Open the page, view its source, and paste that.',
    },
    {
      q: 'I changed my tags but a network still shows the old card. Why?',
      a: 'Networks cache cards, often for days. Most offer a tool to fetch your page again; this preview shows what your current HTML says.',
    },
    {
      q: 'How much HTML can I paste?',
      a: 'Up to 2 MB, pasted or opened as a file, which covers the source of almost any page.',
    },
  ],
  accepts: {
    kinds: ['text/html'],
    maxFiles: 1,
    action: 'Preview link card',
    intent: 'inspect',
    relevance: 30,
    text: ['html'],
  },
  limits: { maxTextBytes: 2 * 1024 * 1024, maxInputBytes: 2 * 1024 * 1024 },
});
