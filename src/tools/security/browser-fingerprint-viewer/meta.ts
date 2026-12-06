import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'browser-fingerprint-viewer',
  category: 'security',
  title: 'Browser Fingerprint Viewer',
  description:
    'See the attributes any website can read to recognise your browser without cookies, with a hint of how identifying each one is.',
  intro:
    'Websites do not need cookies to recognise you. Your screen size, languages, time zone, graphics card, installed fonts and the exact way your browser draws text can be combined into a fingerprint that often singles out one browser among thousands. This page reads the same attributes a fingerprinting script reads, and shows them to you.\n\nEach attribute gets a plain hint: shared by many, varies, distinctive or highly distinctive, and whether your browser hides or randomises it. Everything is read and shown on this page only; nothing is sent, stored or compared with anyone else.',
  keywords: [
    'fingerprinting',
    'device fingerprint',
    'canvas fingerprint',
    'webgl fingerprint',
    'browser tracking',
    'am i unique',
    'privacy check',
    'tracking without cookies',
    'browser identity',
  ],
  related: [
    'security/webrtc-leak-test',
    'code/user-agent-parser',
    'security/security-headers-analyzer',
    'security/suspicious-url-analyzer',
  ],
  howItWorks: [
    'When the page opens, it reads what any script on any website can: navigator and screen properties, the time zone, display preferences, the graphics card WebGL reports, which of 30 common fonts are installed, and a hash of a small drawing on a hidden canvas.',
    'The drawing is made twice. If the two differ, your browser is adding noise to defeat canvas fingerprinting, and the tool says so instead of rating it.',
    'Each value is rated with a rule of thumb about how common it is: one of the most common screen sizes, a single widespread language and 4 or 8 processor cores count as shared by many; exact graphics hardware and canvas hashes count as highly distinctive.',
    'The fingerprint ID is the start of a SHA-256 hash of all the values. It shows how a tracker could label you: change any value and the ID changes.',
  ],
  faq: [
    {
      q: 'Does this tool tell me how unique I am?',
      a: 'Not as a number. Measuring uniqueness needs a database of other people’s fingerprints, and this tool sends nothing anywhere, so it cannot compare. The ratings are general rules of thumb about which values are common and which narrow the crowd.',
    },
    {
      q: 'How can I make my browser harder to fingerprint?',
      a: 'Use a browser that resists fingerprinting: Safari, Firefox with strict tracking protection, Brave or Tor Browser hide or randomise many of these values. Avoid extensions and fonts that few people install, and keep the browser up to date so you look like the majority.',
    },
    {
      q: 'Is the fingerprint ID stored or used to track me?',
      a: 'No. It is computed on this page and disappears when you close it. It is shown so you can see that the same values always give the same label, which is how a tracker would use them.',
    },
    {
      q: 'Why does a value say “Not exposed”?',
      a: 'Some browsers do not offer every property. Device memory, for example, is only reported by Chromium-based browsers, and some privacy settings turn off WebGL or canvas readback entirely.',
    },
  ],
});
