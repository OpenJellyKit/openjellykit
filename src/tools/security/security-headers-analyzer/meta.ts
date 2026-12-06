import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'security-headers-analyzer',
  category: 'security',
  title: 'Security Headers Analyzer',
  description:
    'Paste a page’s HTTP response headers to find missing or weak security headers, with a header line to fix each one.',
  intro:
    'Copy the response headers of a page from your browser’s network panel or from curl -I, paste them here, and see which protections are in place: HTTPS enforcement, a Content-Security-Policy, clickjacking defence, content-type sniffing, the referrer policy, cookie flags and more. Each finding says what it means in plain words, and where there is a standard fix you get the header line to add.\n\nThis tool never contacts the site. It reads only the text you paste, so it works just as well for a staging server, an intranet page or headers from a log.',
  keywords: [
    'http headers',
    'hsts',
    'content security policy',
    'csp check',
    'x-frame-options',
    'clickjacking',
    'referrer policy',
    'cookie flags',
    'header scanner',
    'web security',
  ],
  related: [
    'security/csp-generator',
    'code/http-headers-reference',
    'code/curl-converter',
    'security/certificate-decoder',
    'security/suspicious-url-analyzer',
  ],
  howItWorks: [
    'The paste is read line by line as “name: value” headers. Status lines start a new response, so from a redirect chain only the last response, the page finally served, is analysed.',
    'Each security header is checked against current browser behaviour: HSTS for a max-age of at least a year, the Content-Security-Policy for unsafe-inline, unsafe-eval and wildcard script sources, framing rules, nosniff, the referrer policy, Permissions-Policy and Cross-Origin-Opener-Policy.',
    'Headers that reveal software versions, deprecated headers such as X-XSS-Protection, risky CORS settings and every Set-Cookie line are checked too. Cookie values are never shown, only their names.',
    'The grade starts at 100 and loses 15 points for each problem and 5 for each warning: A from 90, B from 75, C from 60, D from 40. It is this tool’s own rule of thumb, not an industry score.',
  ],
  faq: [
    {
      q: 'Can it fetch the headers for me?',
      a: 'No. It never makes a request, so nothing about the site you check is sent anywhere. In a browser, open the developer tools, select the page in the Network panel and copy its response headers; on the command line, run curl -I followed by the address.',
    },
    {
      q: 'Does a good grade mean the site is secure?',
      a: 'No. Headers are one layer of defence. A site with every header set can still have bugs in its code, and the checks cannot tell whether a Content-Security-Policy suits your pages, only whether it leaves common gaps open.',
    },
    {
      q: 'Why is a missing Referrer-Policy only a note?',
      a: 'Current browsers already default to strict-origin-when-cross-origin, which sends other sites only your origin. Setting it explicitly is still good practice, but leaving it out no longer leaks full addresses.',
    },
    {
      q: 'How much can I paste?',
      a: 'Up to 256 KB of text, far more than any real set of response headers. Several responses from a redirect chain are fine; the last one is analysed.',
    },
  ],
  accepts: {
    kinds: [],
    action: 'Check security headers',
    intent: 'inspect',
    relevance: 60,
    text: ['httpHeaders'],
  },
  limits: { maxTextBytes: 256 * 1024 },
});
