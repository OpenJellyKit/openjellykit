import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  platform: field.select(
    s.platform,
    {
      x: s.platformX,
      threads: s.platformThreads,
      bluesky: s.platformBluesky,
      custom: s.platformCustom,
    },
    'x',
  ),
  customLimit: field.number(s.customLimit, 500, {
    min: 40,
    max: 5000,
    step: 1,
    when: (values) => values.platform === 'custom',
  }),
  breakAt: field.segmented(s.breakAt, { sentence: s.sentences, word: s.words }, 'sentence', {
    help: s.breakHelp,
  }),
  numbering: field.segmented(
    s.numbering,
    { end: s.numberEnd, start: s.numberStart, none: s.numberNone },
    'end',
  ),
  numberStyle: field.segmented(
    s.numberStyle,
    { slash: s.styleSlash, paren: s.styleParen },
    'slash',
    { when: (values) => values.numbering !== 'none' },
  ),
  divider: field.segmented(s.divider, { rule: s.dividerRule, blank: s.dividerBlank }, 'rule'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
