import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('text/smart-quotes-to-straight', {
  direction: 'Direction',
  straighten: 'Curly to straight',
  curl: 'Straight to curly',
  quotes: 'Quotes and apostrophes',
  dashes: 'Dashes',
  ellipses: 'Ellipses',
  inputLabel: 'Text',
  inputPlaceholder: 'Paste text with curly quotes, or straight quotes to curl',
  outputLabel: 'Result',
  sample:
    '“It’s only a draft,” she wrote — “but the ’90s chapter is done…”\nThe 6′2″ shelf costs £40–£55. Don’t say ‘final’ yet.',
  changed: (count: number) =>
    count === 0 ? 'Nothing needed changing.' : `Changed ${pluralize(count, 'character')}.`,
});
