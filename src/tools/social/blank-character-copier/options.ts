import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  character: field.select(
    s.character,
    {
      'hangul-filler': s.hangulFiller,
      'halfwidth-hangul-filler': s.halfwidthHangulFiller,
      'braille-blank': s.brailleBlank,
      'zero-width-space': s.zeroWidthSpace,
      'word-joiner': s.wordJoiner,
      'combining-grapheme-joiner': s.combiningGraphemeJoiner,
      'no-break-space': s.noBreakSpace,
      'en-space': s.enSpace,
      'em-space': s.emSpace,
      'figure-space': s.figureSpace,
      'thin-space': s.thinSpace,
      'hair-space': s.hairSpace,
      'ideographic-space': s.ideographicSpace,
    },
    'hangul-filler',
  ),
  count: field.number(s.count, 1, { min: 1, max: 500, step: 1, unit: s.times, help: s.countHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
