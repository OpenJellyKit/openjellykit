import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  data: field.text(s.data, s.sample, {
    multiline: true,
    mono: true,
    maxLength: 200_000,
    help: s.dataHelp,
  }),
  delimiter: field.select(
    s.delimiter,
    { auto: s.auto, comma: s.comma, semicolon: s.semicolon, tab: s.tab, pipe: s.pipe },
    'auto',
  ),
  header: field.toggle(s.header, true),
  caption: field.text(s.caption, '', { maxLength: 300, help: s.captionHelp }),
  styling: field.segmented(
    s.styling,
    { none: s.plain, basic: s.basic, striped: s.striped },
    'basic',
  ),
  inline: field.toggle(s.inline, false, {
    help: s.inlineHelp,
    when: (values) => values.styling !== 'none',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
