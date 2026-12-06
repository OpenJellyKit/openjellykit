import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  group: field.select(
    s.show,
    {
      all: s.groupAll,
      bold: s.groupBold,
      italic: s.groupItalic,
      cursive: s.groupCursive,
      bubble: s.groupBubble,
      small: s.groupSmall,
      lines: s.groupLines,
      upsideDown: s.groupUpsideDown,
      other: s.groupOther,
    },
    'all',
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
export type Group = Options['group'];
