import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  how: field.segmented(
    s.how,
    { inner: s.howInner, left: s.howLeft, right: s.howRight, full: s.howFull },
    'left',
    { help: s.howHelp },
  ),
  leftKey: field.text(s.leftKey, '', {
    mono: true,
    maxLength: 1000,
    placeholder: s.keyPlaceholder,
    help: s.leftKeyHelp,
  }),
  rightKey: field.text(s.rightKey, '', {
    mono: true,
    maxLength: 1000,
    placeholder: s.keyPlaceholder,
    help: s.rightKeyHelp,
  }),
  matchCase: field.toggle(s.matchCase, false),
  trim: field.toggle(s.trim, true),
  delimiter: field.select(
    s.delimiter,
    {
      auto: s.delimiterAuto,
      comma: s.delimiterComma,
      semicolon: s.delimiterSemicolon,
      tab: s.delimiterTab,
      pipe: s.delimiterPipe,
    },
    'auto',
  ),
  header: field.toggle(s.header, true),
} satisfies Fields;

export type JoinOptions = FieldValues<typeof fields>;
