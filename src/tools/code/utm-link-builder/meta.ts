import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'utm-link-builder',
  category: 'code',
  title: 'UTM Link Builder',
  description:
    'Build campaign tracking links with utm_source, utm_medium, utm_campaign, term and content, from presets or your own values.',
  intro:
    'Enter the page a campaign should send people to, pick a channel preset such as an email newsletter, Google Ads or a printed QR code, or type your own source and medium, and name the campaign. The link updates as you type, with every value correctly encoded and ready to copy.\n\nParameters already on the address are kept and old utm_ values are replaced, so you can rework an existing link. Values can be lower-cased and their spaces turned into underscores or hyphens, which keeps reports from splitting one source into several. Your settings live in the page address, so bookmarking the page saves a setup to reuse.',
  keywords: [
    'utm builder',
    'campaign url',
    'tracking link',
    'utm parameters',
    'google analytics',
    'utm_source',
    'utm_campaign',
    'campaign tagging',
    'marketing link',
  ],
  related: [
    'code/utm-remover',
    'code/tracking-link-cleaner',
    'code/query-string-builder',
    'code/url-parser',
    'social/qr-code-generator',
  ],
  howItWorks: [
    'The page address is read as a URL; https:// is added if you left the scheme off.',
    'Any utm_source, utm_medium, utm_campaign, utm_term and utm_content already on it are removed; other parameters and the #anchor stay as they were.',
    'Your values are trimmed, optionally lower-cased and de-spaced, percent-encoded, and added in the usual order.',
  ],
  faq: [
    {
      q: 'Which fields are required?',
      a: 'Source, medium and campaign. Term is meant for paid search keywords and content for telling apart ads or links that point to the same page; leave them empty if you do not need them.',
    },
    {
      q: 'How do I save a setup to reuse?',
      a: 'Your choices are kept in the address of this page, so bookmark it. Opening the bookmark later restores the same settings. Nothing is stored on this site.',
    },
    {
      q: 'Why lower-case the values?',
      a: 'Analytics tools are case-sensitive, so Newsletter and newsletter would show up as two sources. Lower-casing everything keeps reports tidy.',
    },
    {
      q: 'Does it shorten links?',
      a: 'No. Shortening needs an online service, and this tool works entirely in your browser.',
    },
  ],
  accepts: {
    kinds: [],
    action: 'Add campaign tags',
    intent: 'edit',
    relevance: 55,
    text: ['url'],
  },
});
