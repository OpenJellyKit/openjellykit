import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'user-agent-parser',
  category: 'code',
  title: 'User Agent Parser',
  description:
    'Read a user-agent string from a log or header as browser, rendering engine, operating system and device type.',
  intro:
    'Paste a User-Agent header from a server log, an analytics export or a bug report, and see which browser and version sent it, which rendering engine it uses, the operating system and whether it came from a desktop, phone, tablet, TV or a crawler. "Load sample input" fills in the string this browser sends, so you can see your own.\n\nModern browsers freeze parts of the string for privacy: Windows 11 still says Windows 10, macOS stays at 10.15.7 and Chrome sends only its major version. Where that happens the result says so, rather than reporting a version that is not real.',
  keywords: [
    'ua string',
    'useragent',
    'browser detection',
    'what browser',
    'device detection',
    'user agent lookup',
    'crawler',
    'bot detection',
    'http header',
  ],
  related: [
    'code/http-headers-reference',
    'code/url-parser',
    'code/github-url-parser',
    'code/http-status-codes',
  ],
  howItWorks: [
    'The string is matched against the patterns of known browsers, engines, operating systems and crawlers by the open-source bowser library, loaded the first time you inspect a string.',
    'Device type comes from markers such as Mobile, iPad, Android and TV in the string.',
    'Known frozen values (Windows NT 10.0, macOS 10.15.7, Android 10; K, Chrome x.0.0.0) are pointed out so they are not mistaken for real versions.',
  ],
  faq: [
    {
      q: 'Can I trust what a user-agent string says?',
      a: 'Only as a hint. Any client can send any string, browsers deliberately hide details, and some bots pretend to be browsers. Do not base security decisions on it.',
    },
    {
      q: 'Why does it say Windows 10 when I use Windows 11?',
      a: 'Windows 11 browsers still send Windows NT 10.0. The real version is only available through client hints, which are not part of the string.',
    },
    {
      q: 'Is my user-agent string sent anywhere?',
      a: 'No. Parsing happens in this tab and the string is not stored or sent.',
    },
  ],
  accepts: {
    kinds: [],
    action: 'Parse user agent',
    intent: 'inspect',
    relevance: 80,
    text: ['userAgent'],
  },
  limits: { maxTextBytes: 16 * 1024 },
});
