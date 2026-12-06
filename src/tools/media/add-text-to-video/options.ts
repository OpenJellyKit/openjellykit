import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** One caption. The first caption takes these from the address or a preset; more are added. */
export const fields = {
  text: field.text(s.text, '', { multiline: true, placeholder: s.textPlaceholder, maxLength: 500 }),
  start: field.text(s.start, '0:00', { mono: true, placeholder: '0:00', inputMode: 'decimal' }),
  end: field.text(s.end, '', {
    mono: true,
    placeholder: s.endPlaceholder,
    inputMode: 'decimal',
    help: s.timeHelp,
  }),
  position: field.select(
    s.position,
    {
      'top-left': s.topLeft,
      top: s.top,
      'top-right': s.topRight,
      left: s.left,
      center: s.center,
      right: s.right,
      'bottom-left': s.bottomLeft,
      bottom: s.bottom,
      'bottom-right': s.bottomRight,
    },
    'bottom',
  ),
  moveRight: field.slider(s.moveRight, 0, { min: -50, max: 50, step: 1, unit: s.percent }),
  moveDown: field.slider(
    s.moveDown,
    0,
    { min: -50, max: 50, step: 1, unit: s.percent },
    { help: s.moveHelp },
  ),
  size: field.slider(
    s.size,
    7,
    { min: 2, max: 30, step: 0.5, unit: s.percent },
    { help: s.sizeHelp },
  ),
  font: field.select(
    s.font,
    { sans: s.sans, serif: s.serif, mono: s.mono, display: s.display, handwriting: s.handwriting },
    'sans',
  ),
  bold: field.toggle(s.bold, true),
  color: field.color(s.color, '#ffffff'),
  backing: field.segmented(s.backing, { outline: s.outline, box: s.box, none: s.none }, 'outline'),
  backColor: field.color(s.backColor, '#000000', {
    when: (values) => values.backing !== 'none',
  }),
  boxOpacity: field.slider(
    s.boxOpacity,
    75,
    { min: 10, max: 100, step: 5, unit: s.percent },
    { when: (values) => values.backing === 'box' },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;

/** A slider for where the preview is taken from, in percent of the video. */
export const previewFields = {
  at: field.slider(
    s.previewAt,
    50,
    { min: 0, max: 100, step: 0.5, unit: s.percent },
    { help: s.previewHelp },
  ),
} satisfies Fields;
