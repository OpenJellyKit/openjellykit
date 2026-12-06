import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'query-string-builder',
  category: 'code',
  title: 'Query String Builder',
  description:
    'Type name=value lines and get a correctly encoded query string or full URL, with lists written in the style your server expects.',
  intro:
    'Write one parameter per line as name=value and get the encoded query string as you type. Accents, emoji, spaces, ampersands and equals signs in values are all percent-encoded, so the server reads back exactly what you wrote.\n\nRepeat a name to send a list, and choose how lists are written: repeated (a=1&a=2), with brackets for PHP and Rails (a[]=1&a[]=2), indexed (a[0]=1), or comma-separated. Add a base URL to get a complete link; parameters it already has are kept, and a #fragment stays at the end.',
  keywords: [
    'build query string',
    'url parameters',
    'encode parameters',
    'urlsearchparams',
    'make url with parameters',
    'query params',
    'array parameters',
    'get request url',
  ],
  related: [
    'code/query-string-parser',
    'code/url-encoder',
    'code/url-parser',
    'code/utm-link-builder',
    'code/fetch-code-generator',
  ],
  howItWorks: [
    'Each line is split at its first =, so a value may contain = signs. Spaces around the name and the value are dropped, and blank lines are skipped.',
    "Names and values are encoded with the same rules as encodeURIComponent: everything except letters, digits and - _ . ! ~ * ' ( ) becomes %XX. Choose + instead of %20 for spaces if your server expects form encoding.",
    'In the repeat style every line keeps its place. In the bracket, index and comma styles, all values of a repeated name are written together, where the name first appears.',
  ],
  faq: [
    {
      q: 'Which list style should I use?',
      a: 'Repeated names are the web default and what URLSearchParams and most frameworks read. PHP and Ruby on Rails expect brackets, some JavaScript libraries read indexes, and many REST APIs document a comma list. Check what your server parses.',
    },
    {
      q: 'Why are the brackets in a[] not encoded?',
      a: 'Servers that use the bracket style read them either way, and leaving them as written keeps the query readable. Browsers send them unchanged.',
    },
    {
      q: 'Is the URL opened or checked online?',
      a: 'No. The base URL is only checked for its form in this page; nothing is requested. Up to 1 MB of parameters can be built at once.',
    },
  ],
  limits: { maxTextBytes: 1024 * 1024 },
});
