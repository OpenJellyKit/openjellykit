import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'rss-feed-viewer',
  category: 'social',
  title: 'RSS Feed Viewer',
  description:
    'Open an RSS or Atom feed file or paste its XML to read the channel and every item, and see which required fields are missing or malformed.',
  intro:
    'When a podcast app or feed reader refuses your feed, or you just want to see what is in one, paste the XML or open the saved file. The channel details come first, then a table of every item with its title, date and link, and the first ten items in full with their summary, author and any attached audio or video.\n\nAlongside, each problem is listed with where it is: a missing title, link or description, a date readers cannot parse, a relative link, a duplicate guid, an enclosure without a length. RSS 2.0, RSS 1.0 and Atom 1.0 are understood. The tool reads only what you give it; it cannot fetch a feed from its address, so save the feed from your browser first.',
  keywords: [
    'atom feed',
    'feed validator',
    'rss validator',
    'rss reader',
    'podcast feed check',
    'feed xml',
    'rss checker',
    'pubdate format',
    'enclosure',
    'rss items',
  ],
  related: [
    'data/xml-validator',
    'data/xml-formatter',
    'social/open-graph-image-maker',
    'code/url-parser',
  ],
  howItWorks: [
    'The XML is first checked for well-formedness. A feed with a broken tag stops here with the line and column of the problem, because readers reject such feeds outright.',
    'The root element decides the format: <rss> is RSS 2.0, <rdf:RDF> is RSS 1.0 and <feed> is Atom. Each item is read for its title, link, date, identifier, author, summary and attachment.',
    'RSS dates must follow RFC 822 (Tue, 03 Dec 2026 09:30:00 GMT) and Atom dates RFC 3339 (2026-12-03T09:30:00Z). Dates are parsed by this tool, not by the browser, so every browser gives the same answer, and they are shown in UTC.',
    'Descriptions are shown as plain text with the HTML tags removed. Nothing from the feed is rendered as a web page, and no image or link in it is loaded.',
  ],
  faq: [
    {
      q: 'Can I enter the address of a feed instead?',
      a: 'No. Fetching another site’s feed from a web page is usually blocked by the browser, and this tool sends no requests at all. Open the feed address in a browser tab, save the page or copy its source, and give that to the tool.',
    },
    {
      q: 'Is this a full feed validator?',
      a: 'It checks the fields each format requires and the date, link and identifier rules that most often break readers. It does not check extensions such as the iTunes podcast tags against their own rules.',
    },
    {
      q: 'Why is the date shown differently from my feed?',
      a: 'Dates are converted to UTC so that items from different time zones sort and compare correctly. The time is the same moment, written in another zone.',
    },
    {
      q: 'How large a feed can it read?',
      a: 'Up to 5 MB of XML. The items table shows the first 300 items and the full view the first ten; the counts and problems cover every item.',
    },
  ],
  accepts: {
    kinds: ['application/xml', 'application/rss+xml', 'application/atom+xml'],
    maxFiles: 1,
    action: 'Read feed',
    intent: 'inspect',
    relevance: 80,
    bestFor: ['application/rss+xml', 'application/atom+xml'],
    text: ['xml'],
  },
  limits: { maxTextBytes: 5 * 1024 * 1024, maxInputBytes: 5 * 1024 * 1024 },
});
