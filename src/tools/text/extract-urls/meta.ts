import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'extract-urls',
  category: 'text',
  title: 'URL Extractor',
  description:
    'Pull every http, https and www link out of text or page source into a clean list, one link per line.',
  intro:
    'Got a long document, a chat export or a page of HTML full of links? Paste it here and every web address that starts with http://, https:// or www. is listed on its own line, with the full stops, commas and closing brackets of the surrounding sentence trimmed off. A link that genuinely contains brackets, such as an encyclopedia article title, keeps them.\n\nRepeats are removed and the list is sorted A to Z by default; switch Order to keep the links in the sequence they appear.',
  keywords: [
    'link extractor',
    'extract links',
    'find links in text',
    'pull urls',
    'link list',
    'hyperlinks',
    'website addresses',
    'href',
  ],
  faq: [
    {
      q: 'Which links are found?',
      a: 'Any address that starts with http://, https:// or www., in any letters including international domain names. A bare domain such as example.com is not picked up, because in ordinary text it is too easily confused with file names and abbreviations.',
    },
    {
      q: 'Are duplicates that differ only in case removed?',
      a: 'No. The path of a link can be case sensitive, so /Page and /page are kept as two links. Exact repeats are removed while Remove duplicates is on.',
    },
    {
      q: 'Does it visit the links?',
      a: 'No. Nothing is fetched or checked; the links are only found in the text you paste, inside this browser tab.',
    },
  ],
  accepts: {
    kinds: ['textual'],
    maxFiles: 1,
    action: 'Extract links',
    intent: 'extract',
    relevance: 30,
    boostWhen: ['containsUrls'],
  },
  produces: { kinds: ['text/plain'] },
  preset: { of: 'text/extract-emails', values: { find: 'urls' } },
});
