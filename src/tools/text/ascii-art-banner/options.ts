import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  font: field.select(
    s.font,
    {
      letter: s.fontLetter,
      'ansi-compact': s.fontAnsiCompact,
      classy: s.fontClassy,
      'coder-mini': s.fontCoderMini,
      emboss: s.fontEmboss,
      'emboss-2': s.fontEmboss2,
      future: s.fontFuture,
      'future-smooth': s.fontFutureSmooth,
      'future-thin': s.fontFutureThin,
      pagga: s.fontPagga,
      'small-block': s.fontSmallBlock,
      'small-braille': s.fontSmallBraille,
    },
    // The one font that draws text in plain ASCII, as the tool's name promises.
    'letter',
  ),
  layout: field.select(
    s.layout,
    {
      default: s.layoutDefault,
      full: s.layoutFull,
      fitted: s.layoutFitted,
      smush: s.layoutSmush,
      universal: s.layoutUniversal,
    },
    'default',
    { help: s.layoutHelp },
  ),
  align: field.segmented(s.align, { left: s.left, center: s.center, right: s.right }, 'left'),
  wrap: field.toggle(s.wrap, true),
  width: field.number(s.width, 80, {
    min: 20,
    max: 400,
    step: 1,
    unit: s.columns,
    when: (values) => values.wrap === true,
  }),
  comment: field.select(
    s.comment,
    {
      none: s.commentNone,
      slash: s.commentSlash,
      hash: s.commentHash,
      block: s.commentBlock,
      html: s.commentHtml,
    },
    'none',
    { help: s.commentHelp },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
