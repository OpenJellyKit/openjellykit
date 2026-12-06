import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'http-headers-reference',
  category: 'code',
  title: 'HTTP Headers Reference',
  description:
    'Search common HTTP request and response headers to see what each one does, an example value and where it is defined.',
  intro:
    'A searchable guide to 67 headers you meet when building or debugging web requests: content negotiation, caching, cookies, authentication, CORS, redirects, range requests, proxies and the security headers browsers enforce. Filter to the headers a client sends or those a server returns, and search by name or by what you are trying to do.\n\nWhen a dozen headers or fewer match, each one shows its purpose, a realistic example you can copy, whether it travels in requests, responses or both, and the specification or convention it comes from.',
  keywords: [
    'request headers',
    'response headers',
    'cors headers',
    'cache-control',
    'security headers',
    'content-type',
    'header list',
    'http header meaning',
  ],
  related: [
    'code/http-status-codes',
    'code/fetch-code-generator',
    'code/curl-generator',
    'code/httpie-command-generator',
    'code/http-client',
  ],
  howItWorks: [
    'Every word you type must appear in the header’s name or its description. Hyphens in names can be typed as spaces, and a trailing colon is ignored.',
    'The Sent in filter keeps headers that travel in that direction, including the ones such as Content-Type that appear in both.',
    'More than twelve matches are listed as a compact table; twelve or fewer each get a full entry with an example line you can copy.',
    'The list is part of the page, so it works offline and nothing you search for leaves your device.',
  ],
  faq: [
    {
      q: 'Is this every HTTP header?',
      a: 'No. It covers the headers most people meet in everyday web and API work. Hundreds more are registered for specific protocols and products; a header that is not here is usually documented by the system that uses it.',
    },
    {
      q: 'What do the X- headers mean?',
      a: 'The X- prefix once marked experimental headers. Several, such as X-Forwarded-For and X-Frame-Options, became widespread anyway. New headers no longer use the prefix, and the list notes when one is only a convention.',
    },
    {
      q: 'Are header names case-sensitive?',
      a: 'No. Content-Type and content-type are the same header. HTTP/2 and HTTP/3 send all names in lower case, which is why developer tools often show them that way.',
    },
  ],
});
