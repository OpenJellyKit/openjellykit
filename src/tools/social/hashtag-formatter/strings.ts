import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('social/hashtag-formatter', {
  letterCase: 'Letter case',
  camelCase: 'CamelCase',
  lowercase: 'lowercase',
  asTyped: 'As typed',
  order: 'Order',
  inputOrder: 'As listed',
  alphabetical: 'A to Z',
  shortestFirst: 'Shortest first',
  maxCount: 'Most hashtags',
  maxCountHelp: 'Keeps the first ones in your list. 0 means no limit.',
  separator: 'Separate with',
  spaces: 'Spaces',
  newLines: 'New lines',
  inputLabel: 'Words or phrases',
  inputPlaceholder: 'One per line, or separated by commas',
  outputLabel: 'Hashtags',
  sample:
    'summer holiday\nbeach life, sunset\n#travel #wanderlust\nself-care\ndon’t stop exploring\nCafé crème\nBeach Life\n2025',
  noTags: 'No hashtags could be made. Each entry needs at least one letter.',
  hashtags: (count: number) => pluralize(count, 'hashtag'),
  summary: (made: string, details: string) => (details ? `${made}. ${details}.` : `${made}.`),
  duplicates: (count: number) => `${pluralize(count, 'duplicate')} removed`,
  overLimit: (count: number) => `${count} over the limit left out`,
  numbersOnly: (count: number) =>
    `${count} skipped for having no letters (most platforms do not link number-only tags)`,
  joinDetails: (parts: string[]) => parts.join('; '),
});
