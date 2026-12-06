import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const hasCaption = (v: Record<string, unknown>) => String(v.caption ?? '').trim() !== '';

export const MAX_CAPTION = 80;

export const fields = {
  shape: field.segmented(s.shape, { square: s.square, original: s.original }, 'square', {
    help: s.shapeHelp,
  }),
  frameColor: field.color(s.frameColor, '#fbfaf5'),
  caption: field.text(s.caption, '', {
    placeholder: s.captionPlaceholder,
    maxLength: MAX_CAPTION,
    help: s.captionHelp,
  }),
  captionFont: field.segmented(
    s.captionFont,
    { handwriting: s.handwriting, plain: s.plain },
    'handwriting',
    { when: hasCaption, help: s.captionFontHelp },
  ),
  captionColor: field.color(s.captionColor, '#2d2a26', { when: hasCaption }),
  tilt: field.slider(s.tilt, 0, { min: -10, max: 10, step: 0.5, unit: s.degrees }),
  shadow: field.toggle(s.shadow, true),
  backdrop: field.segmented(
    s.backdrop,
    { transparent: s.transparent, color: s.color },
    'transparent',
    { help: s.backdropHelp, when: (v) => v.shadow === true || Number(v.tilt) !== 0 },
  ),
  backdropColor: field.color(s.backdropColor, '#e9e5dd', {
    when: (v) => v.backdrop === 'color' && (v.shadow === true || Number(v.tilt) !== 0),
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
