import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'sitemap-xml-generator',
  category: 'social',
  title: 'Sitemap XML Generator',
  description:
    'Paste a list of page addresses and get a valid sitemap.xml, with optional last-modified dates, change frequency and priority.',
  intro:
    'Turn a plain list of addresses into a sitemap that search engines can read. Paste one address per line, or open a text file, and choose a last-modified date, a change frequency and a priority to apply to every page. Any line can set its own values after the address, separated by spaces or tabs, so a column copied from a spreadsheet works too.\n\nAddresses are checked and written in the encoded form the protocol asks for: non-ASCII letters are percent-encoded and ampersands are escaped. Repeated addresses are listed once, and the tool tells you when the list mixes several sites or goes past the 50,000-address limit of one sitemap.',
  keywords: [
    'xml sitemap',
    'sitemap maker',
    'url list',
    'search console',
    'lastmod',
    'changefreq',
    'crawl',
    'seo',
    'urlset',
    'index pages',
  ],
  related: [
    'social/robots-txt-generator',
    'social/meta-tag-generator',
    'social/schema-markup-generator',
    'code/url-encoder',
    'data/xml-formatter',
    'code/url-parser',
  ],
  howItWorks: [
    'Each line is read as an address followed by up to three values in any order: a date such as 2026-11-30 becomes lastmod, a word such as weekly becomes changefreq, and a number from 0 to 1 becomes priority. Values on a line win over the defaults in the options.',
    'Addresses are parsed by the browser and written in their standard form, so a café path becomes caf%C3%A9 and a bare domain gains its closing slash. The five characters XML reserves are escaped.',
    'Blank lines and lines starting with # are skipped. Dates are checked against the W3C date format the protocol uses, including the number of days in each month.',
  ],
  faq: [
    {
      q: 'Do search engines use change frequency and priority?',
      a: 'Google has said it ignores both and reads lastmod only when it is accurate. Other engines may still use them. Leave them out if you are unsure; the sitemap is valid either way.',
    },
    {
      q: 'How many addresses can one sitemap hold?',
      a: 'The protocol allows 50,000 addresses and 50 MB uncompressed per file. This tool stops at 50,000 and asks you to split the list. Pasted text is limited to 5 MB.',
    },
    {
      q: 'Where do I put the file?',
      a: 'Usually at the root of the site, as /sitemap.xml. Then add a Sitemap: line with its full address to robots.txt, or submit it in the search engine’s webmaster tools.',
    },
    {
      q: 'Does the tool crawl my site to find pages?',
      a: 'No. It makes no requests at all, so it only lists the addresses you give it. Export them from your CMS, a spreadsheet or a crawler you run yourself.',
    },
  ],
  accepts: {
    kinds: ['text/plain', 'text/csv', 'text/tab-separated-values'],
    maxFiles: 1,
    action: 'Make a sitemap',
    intent: 'create',
    relevance: 20,
    text: ['url'],
  },
  produces: { kinds: ['application/xml'] },
  limits: { maxTextBytes: 5 * 1024 * 1024 },
});
