import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'url-parser',
  category: 'code',
  title: 'URL Parser',
  description:
    'Split a URL into protocol, username, password, host, port, path segments, query parameters and fragment, each decoded and copyable.',
  intro:
    'Paste a web address and see how a browser reads it, part by part: the protocol, any username and password, the hostname and port, the origin, each segment of the path, every query parameter and the fragment. Encoded text such as %C3%A9 is shown both as written and decoded, so you can tell what a server will actually receive.\n\nIt uses the same URL parser as the browser itself, so international hostnames appear in the punycode form that is really looked up, a port that is the default for the scheme is named as such, and repeated query parameters are each listed and pointed out.',
  keywords: [
    'parse url',
    'url breakdown',
    'url components',
    'split url',
    'hostname',
    'query parameters',
    'path segments',
    'url inspector',
    'punycode',
  ],
  related: [
    'code/query-string-parser',
    'code/url-decoder',
    'code/url-encoder',
    'code/tracking-link-cleaner',
    'code/github-url-parser',
    'code/query-string-builder',
  ],
  howItWorks: [
    'The text is handed to the URL parser built into your browser, which follows the WHATWG URL Standard that every current browser uses.',
    'If there is no scheme but the text looks like a host and path, such as www.example.com/page, it is read as https:// and a note says so.',
    'The path is split on / into segments and the query into name and value pairs; each is shown as written and percent-decoded, with + read as a space in the query as browsers do.',
    'Nothing is fetched or looked up. The address is only taken apart.',
  ],
  faq: [
    {
      q: 'Why does the hostname look different from what I typed?',
      a: 'Hostnames are lowercased, and a name with non-ASCII letters, such as bücher.example, is converted to the punycode form (xn--bcher-kva.example) that DNS uses. The row shows what you wrote underneath.',
    },
    {
      q: 'Why is the port shown as the default?',
      a: 'When a URL has no port, or names the scheme’s usual one (80 for http, 443 for https), browsers connect to that default and leave it out of the address. The row names the port that will be used.',
    },
    {
      q: 'What does it do with a parameter that appears twice?',
      a: 'Both are listed in order, and a note names them. Servers differ: some take the first, some the last, and some read them as a list.',
    },
    {
      q: 'Is the URL opened or sent anywhere?',
      a: 'No. It is only parsed in this page. Nothing is requested from the address, and nothing you paste leaves your device.',
    },
  ],
  accepts: {
    kinds: [],
    action: 'Break down URL',
    intent: 'inspect',
    relevance: 40,
    text: ['url'],
  },
  limits: { maxTextBytes: 1024 * 1024 },
});
