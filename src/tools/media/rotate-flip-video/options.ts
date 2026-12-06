import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  rotate: field.segmented(
    s.rotate,
    { '0': s.none, '90': s.right, '180': s.half, '270': s.left },
    '90',
  ),
  flip: field.segmented(
    s.flip,
    { none: s.noFlip, horizontal: s.horizontal, vertical: s.vertical },
    'none',
    { help: s.flipHelp },
  ),
  how: field.segmented(s.how, { setting: s.setting, pixels: s.pixels }, 'setting', {
    help: s.howHelp,
    when: (values) => values.flip === 'none' && values.rotate !== '0',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
