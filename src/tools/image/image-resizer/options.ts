import { field, type Fields } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  mode: field.segmented(
    s.resize,
    { fit: s.fitWithin, exact: s.exactSize, percent: s.percentage },
    'fit',
  ),
  width: field.number(s.width, 1600, {
    min: 0,
    max: 16384,
    step: 1,
    unit: s.px,
    when: (v) => v.mode !== 'percent',
  }),
  height: field.number(s.height, 1600, {
    min: 0,
    max: 16384,
    step: 1,
    unit: s.px,
    when: (v) => v.mode !== 'percent',
  }),
  fit: field.segmented(
    s.ifTheShapeDiffers,
    { stretch: s.stretch, fill: s.fillAndCrop, pad: s.padToFit },
    'stretch',
    { when: (v) => v.mode === 'exact', help: s.fitHelp },
  ),
  transparentPad: field.toggle(s.transparentBorders, false, {
    when: (v) => v.mode === 'exact' && v.fit === 'pad' && v.format !== 'jpeg',
    help: s.transparentBordersHelp,
  }),
  padColor: field.color(s.borderColour, '#ffffff', {
    when: (v) =>
      v.mode === 'exact' &&
      v.fit === 'pad' &&
      (!v.transparentPad || (v.format !== 'png' && v.format !== 'webp')),
  }),
  percent: field.number(s.scale, 50, {
    min: 1,
    max: 1000,
    step: 1,
    unit: '%',
    when: (v) => v.mode === 'percent',
  }),
  allowUpscale: field.toggle(s.allowEnlarging, false, { when: (v) => v.mode === 'fit' }),
  format: field.select(
    s.saveAs,
    { same: s.sameAsOriginal, jpeg: 'JPEG', png: 'PNG', webp: s.webp },
    'same',
  ),
  quality: field.slider(
    s.quality,
    85,
    { min: 1, max: 100, step: 1 },
    { when: (v) => v.format !== 'png' },
  ),
} satisfies Fields;
