import { formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('text/extract-hashtags', {
  order: 'Order',
  mostUsed: 'Most used',
  firstSeen: 'First seen',
  alphabetical: 'A to Z',
  showCounts: 'Show counts',
  showCountsHelp: 'Adds how often each tag appears, after a tab.',
  mergeCase: 'Ignore case',
  mergeCaseHelp: 'Counts #Travel and #travel as one tag.',
  inputLabel: 'Posts or text',
  inputPlaceholder: 'Paste captions, posts or comments',
  outputLabel: 'Hashtags',
  noneFound: 'No hashtags found.',
  found: (total: number, distinct: number) =>
    `${pluralize(total, 'hashtag')} found, ${formatNumber(distinct)} different.`,
  sample:
    'Golden hour on the harbour wall. #sunset #Travel #photography\n\nSecond day in Lisbon: tiles, trams and far too many pastéis de nata. #travel #Lisboa #foodie\n\nBack home and editing the shots. #Photography #sunset #lightroom #旅行',
});
