import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'tracking-link-cleaner',
  category: 'code',
  title: 'Tracking Link Cleaner',
  description:
    'Strip utm_, fbclid, gclid and other tracking parameters from one link or a whole list, keeping the parameters the page needs.',
  intro:
    'Links copied from newsletters, ads and social apps carry tags that tell the next site where you came from: utm_source, fbclid, gclid, mc_eid and dozens more. Paste one link, a list, or a whole message with links in it, and get the same text back with those tags gone.\n\nOnly parameters on a fixed list of known trackers are removed. Everything else, such as a product id, a search term or a video timestamp, stays exactly as it was written, in the same order and with the same encoding, and so does the text around each link. A note says what was taken out.',
  keywords: [
    'remove utm',
    'strip tracking parameters',
    'fbclid remover',
    'gclid',
    'clean url',
    'link tracking',
    'privacy link',
    'shorten link',
    'utm stripper',
  ],
  related: [
    'code/utm-remover',
    'code/url-parser',
    'code/query-string-parser',
    'code/utm-link-builder',
    'code/url-decoder',
  ],
  howItWorks: [
    'Every link that starts with http:// or https:// is found in the text. Punctuation that ends a sentence, and an unmatched closing bracket, are not treated as part of the link.',
    'Each query parameter name is decoded and compared, ignoring case, with a list of tracking parameters from ad networks, analytics tools, social networks and email platforms, plus every name beginning utm_, mtm_ or hsa_.',
    'Matching parameters are cut out of the link as written; nothing is re-encoded or reordered. If none are left, the ? goes too. The #fragment is never changed.',
  ],
  faq: [
    {
      q: 'Which parameters are removed?',
      a: 'Campaign tags (utm_, Matomo’s mtm_ and pk_ names, hsa_), click ids from Google, Microsoft, Meta, TikTok, X, LinkedIn, Yandex and others (gclid, msclkid, fbclid, ttclid, twclid, yclid…), and email tracking ids from Mailchimp, HubSpot, Marketo and similar (mc_eid, _hsenc, mkt_tok…).',
    },
    {
      q: 'Could removing a parameter break the link?',
      a: 'The list holds only parameters set by tracking systems, which the destination page does not need in order to work. Generic names such as ref, id or source are kept even though some sites use them for tracking, because others need them. A referral or affiliate credit carried by a removed tag will not be counted.',
    },
    {
      q: 'Why was a link like www.example.com left alone?',
      a: 'Only links that start with http:// or https:// are recognised, so that ordinary words with dots in them are never mistaken for links.',
    },
    {
      q: 'Is anything sent to a server?',
      a: 'No. The links are cleaned inside this page and are never opened, followed or uploaded. Up to 5 MB of text can be cleaned at once.',
    },
  ],
  accepts: {
    kinds: ['text/plain'],
    minFiles: 1,
    maxFiles: 1,
    action: 'Clean tracking links',
    intent: 'edit',
    relevance: 10,
    boostWhen: ['containsUrls'],
    text: ['url'],
  },
  produces: { kinds: ['text/plain'] },
  limits: { maxTextBytes: 5 * 1024 * 1024 },
});
