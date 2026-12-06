import { formatNumber, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('text/extract-mentions', {
  order: 'Order',
  mostMentioned: 'Most mentioned',
  firstSeen: 'First seen',
  alphabetical: 'A to Z',
  showCounts: 'Show counts',
  showCountsHelp: 'Adds how often each handle appears, after a tab.',
  mergeCase: 'Ignore case',
  mergeCaseHelp: 'Counts @Alice and @alice as one handle.',
  inputLabel: 'Posts or text',
  inputPlaceholder: 'Paste posts, replies or a chat log',
  outputLabel: 'Handles',
  noneFound: 'No @mentions found.',
  found: (total: number, distinct: number) =>
    `${pluralize(total, 'mention')} found, ${formatNumber(distinct)} different.`,
  sample:
    'Huge thanks to @maria_codes and @devon.lee for the review, and to @Maria_Codes again for the fix.\n\nSlides are up, ping @events-team if the link breaks. Questions to hello@example.org.\n\nAlso on the fediverse: @nadia@fosstodon.org',
});
