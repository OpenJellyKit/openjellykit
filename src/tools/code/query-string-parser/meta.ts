import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'query-string-parser',
  category: 'code',
  title: 'Query String Parser',
  description:
    'List every parameter in a URL or query string, decoded and in order, repeated names included, as a table or as JSON.',
  intro:
    'Paste a full URL or just the part after the question mark, and every parameter is listed in the order it appears, with its name and value percent-decoded. Repeated names, such as color=blue&color=black, are each kept and pointed out, and parameters with an empty value or no = at all are listed too.\n\nSwitch to JSON to get an object you can paste into code or a test, where a name that appears more than once holds a list. Decoding follows the browser’s own rules, with + read as a space unless you turn that off.',
  keywords: [
    'parse query string',
    'url parameters',
    'get parameters',
    'query params to json',
    'urlsearchparams',
    'decode query',
    'search params',
    'url arguments',
  ],
  related: [
    'code/query-string-builder',
    'code/url-parser',
    'code/url-decoder',
    'code/tracking-link-cleaner',
    'code/json-formatter',
  ],
  howItWorks: [
    'If the text is a URL, only the part between ? and # is read; otherwise the whole text is taken as a query string. Line breaks count as separators, like &.',
    'Each piece is split at its first =, so a value may itself contain = signs. Names and values are percent-decoded as UTF-8.',
    'A sequence that is not valid UTF-8, such as %FF, is left as written and counted in a note instead of being replaced.',
    'The table lists up to 1,000 parameters; the JSON view always holds all of them.',
  ],
  faq: [
    {
      q: 'Why do two values appear for the same name?',
      a: 'The query really contains that name twice. Frameworks treat this differently: some keep the first, some the last, and some collect a list. The table shows both so you can see what the server receives.',
    },
    {
      q: 'When should I turn off "Read + as a space"?',
      a: 'Browsers and HTML forms write a space as + in query strings, so it is on by default. Some APIs and signed URLs treat + as a literal plus sign; turn it off to read those correctly.',
    },
    {
      q: 'How large a query can it handle?',
      a: 'Up to 1 MB of text, far beyond the length any browser or server accepts in a real URL. Nothing is uploaded; parsing happens in this page.',
    },
  ],
  accepts: {
    kinds: [],
    action: 'List query parameters',
    intent: 'inspect',
    relevance: 35,
    text: ['url'],
  },
  limits: { maxTextBytes: 1024 * 1024 },
});
