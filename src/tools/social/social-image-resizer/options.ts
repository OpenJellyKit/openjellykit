import { field, type Fields } from '@/lib/fields';
import { PRESETS, type PresetId } from './logic';
import { s } from './strings';

const presetOptions = Object.fromEntries(
  Object.entries(PRESETS).map(([id, preset]) => [
    id,
    `${preset.label} (${preset.width} × ${preset.height})`,
  ]),
) as Record<PresetId, string>;

export const fields = {
  preset: field.select(s.size, presetOptions, 'instagram-square'),
  fit: field.segmented(s.framing, { cover: s.fillAndCrop, contain: s.fitInside }, 'cover'),
  zoom: field.slider(s.zoom, 100, { min: 50, max: 300, step: 1, unit: '%' }),
  focusX: field.slider(s.horizontalPosition, 50, { min: 0, max: 100, step: 1, unit: '%' }),
  focusY: field.slider(s.verticalPosition, 50, { min: 0, max: 100, step: 1, unit: '%' }),
  background: field.color(s.background, '#ffffff', {
    help: s.shownWhereverTheImage,
  }),
} satisfies Fields;
