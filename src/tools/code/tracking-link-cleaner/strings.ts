import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('code/tracking-link-cleaner', {
  scope: 'Remove',
  all: 'All known trackers',
  utm: 'Only utm_ parameters',
  scopeHelp: 'Everything else in each link is kept exactly as written.',
  inputLabel: 'Links or text',
  inputPlaceholder: 'Paste one link, a list of links, or any text with links in it',
  resultLabel: 'Cleaned',
  sample:
    'Shoes: https://shop.example.com/p/trail-runner?size=42&color=blue&utm_source=newsletter&utm_medium=email&utm_campaign=spring_sale\nArticle: https://news.example.org/2026/05/rivers.html?fbclid=IwAR2xYz0Q&ref=frontpage#comments\nVideo: https://video.example.net/watch?v=abc123&gclid=Cj0KCQjw&t=42s\nAlready clean: https://example.com/about',
  noLinks: 'No links starting with http:// or https:// were found.',
  nothingRemoved: (links: number) =>
    `No tracking parameters found in ${pluralize(links, 'link')}. Nothing was changed.`,
  removed: (parameters: number, changed: number, links: number, names: string) =>
    `Removed ${pluralize(parameters, 'parameter')} from ${changed} of ${pluralize(links, 'link')}: ${names}.`,
  andMore: (names: string, more: number) => `${names} and ${more} more`,
});
