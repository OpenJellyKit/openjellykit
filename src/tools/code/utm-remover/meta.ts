import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'utm-remover',
  category: 'code',
  title: 'UTM Remover',
  description:
    'Take utm_source, utm_medium, utm_campaign and every other utm_ tag off your links, leaving all other parameters in place.',
  intro:
    'Campaign links pick up a tail of utm_source, utm_medium, utm_campaign, utm_term and utm_content tags that analytics tools use to credit a visit. When you want to share or store the plain address, paste the link here, or a list, or a whole document full of them, and every parameter whose name starts with utm_ is cut out.\n\nThis page touches nothing but utm_ tags, so a click id or another parameter you mean to keep survives. Switch Remove to "All known trackers" to also drop fbclid, gclid, mc_eid and similar.',
  keywords: [
    'remove utm parameters',
    'strip utm tags',
    'utm_source',
    'utm_campaign',
    'clean campaign url',
    'google analytics tags',
    'utm cleaner',
  ],
  faq: [
    {
      q: 'Which tags does it remove?',
      a: 'Every query parameter whose name begins with utm_, in any letter case: the five standard ones (source, medium, campaign, term, content) and extras such as utm_id or utm_source_platform. Nothing else is changed.',
    },
    {
      q: 'Will the link still go to the same page?',
      a: 'Yes. UTM tags are read only by analytics scripts; the server ignores them when choosing what to show. The visit simply will not be credited to the campaign.',
    },
    {
      q: 'What happens to text around the links?',
      a: 'It stays exactly as it was. Only links starting with http:// or https:// are edited, so you can paste an email or a page of notes and get it back with clean links.',
    },
  ],
  accepts: {
    kinds: ['text/plain'],
    minFiles: 1,
    maxFiles: 1,
    action: 'Remove UTM tags',
    intent: 'edit',
    relevance: 8,
    boostWhen: ['containsUrls'],
    text: ['url'],
  },
  produces: { kinds: ['text/plain'] },
  preset: { of: 'code/tracking-link-cleaner', values: { scope: 'utm' } },
});
