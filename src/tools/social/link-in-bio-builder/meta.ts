import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'link-in-bio-builder',
  category: 'social',
  title: 'Link in Bio Builder',
  description:
    'Build a one-page list of your links and download it as a single HTML file you can host anywhere, with no account or subscription.',
  intro:
    'Social profiles allow one link. This tool makes the page that link points to: your name, a short bio, an optional photo and a button for each of your links, in one of four color themes or your own colors, with the button shape and typeface you choose.\n\nWhen it looks right, download index.html. It is a single, self-contained file with its style and photo inside it and no scripts or trackers, so it loads fast and works on any static host: GitHub Pages, Netlify, Cloudflare Pages or your own web space.',
  keywords: [
    'bio link page',
    'bio page',
    'link page',
    'landing page',
    'links page',
    'instagram bio link',
    'tiktok bio link',
    'static html page',
  ],
  related: [
    'social/qr-code-generator',
    'social/profile-picture-maker',
    'social/meta-tag-generator',
    'social/open-graph-image-maker',
    'social/hashtag-formatter',
  ],
  howItWorks: [
    'Each line of the links box becomes a button. The address is the last word on the line (or a phone number at its end) and the rest is the label; bare domains get https:// added and email addresses become mailto links.',
    'Only web, email and phone addresses are allowed, so a pasted script link can never end up on your page; lines without an address are listed so you can fix them.',
    'Everything you type is escaped before it goes into the HTML, and the photo is cropped to a square, made 240 px wide and embedded in the file.',
    'Nothing is saved: the page lives in this tab until you download it, so keep the file, and edit it by hand later if you like.',
  ],
  faq: [
    {
      q: 'Where do I put the file?',
      a: 'Any static web host will serve it: GitHub Pages, Netlify and Cloudflare Pages have free plans, and most web hosting accepts an uploaded index.html. Then put the page’s address in your social profile.',
    },
    {
      q: 'Will my changes be here next time?',
      a: 'No. This tool keeps nothing between visits, on purpose. Download the HTML when you are done; to change it later, edit the file in a text editor or build it again here.',
    },
    {
      q: 'Does the page track visitors?',
      a: 'No. The file has no scripts, no analytics and no external fonts or images. If you want visit counts, use your host’s own statistics.',
    },
    {
      q: 'How many links can I add?',
      a: 'Up to 30, which is more than anyone scrolls through on a phone. Five to eight is a comfortable number.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    maxFiles: 1,
    action: 'Use as link page photo',
    intent: 'create',
    relevance: 3,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['text/html'] },
  limits: { maxInputBytes: 25 * 1024 * 1024 },
});
