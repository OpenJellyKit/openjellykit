import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  size: field.segmented(
    s.size,
    { '1080': s.p1080, '720': s.p720, '480': s.p480, '360': s.p360, custom: s.custom },
    '720',
    { help: s.sizeHelp },
  ),
  width: field.number(s.width, 1280, {
    min: 0,
    max: 7680,
    step: 2,
    unit: s.pixels,
    when: (values) => values.size === 'custom',
  }),
  height: field.number(s.height, 720, {
    min: 0,
    max: 7680,
    step: 2,
    unit: s.pixels,
    help: s.exactHelp,
    when: (values) => values.size === 'custom',
  }),
  keepAspect: field.toggle(s.keepAspect, true, {
    help: s.keepAspectHelp,
    when: (values) => values.size === 'custom',
  }),
  upscale: field.toggle(s.upscale, false, { help: s.upscaleHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
