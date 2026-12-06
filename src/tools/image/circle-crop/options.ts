import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  zoom: field.slider(s.zoom, 100, { min: 100, max: 500, step: 1, unit: '%' }, { help: s.zoomHelp }),
  x: field.slider(s.x, 0, { min: -100, max: 100, step: 1 }, { help: s.xHelp }),
  y: field.slider(s.y, 0, { min: -100, max: 100, step: 1 }, { help: s.yHelp }),
  size: field.select(
    s.size,
    {
      source: s.fullSize,
      '1024': s.pixels(1024),
      '512': s.pixels(512),
      '400': s.pixels(400),
      '256': s.pixels(256),
      '128': s.pixels(128),
    },
    'source',
  ),
  outline: field.slider(
    s.outline,
    0,
    { min: 0, max: 15, step: 0.5, unit: '%' },
    { help: s.outlineHelp },
  ),
  outlineColor: field.color(s.outlineColor, '#ffffff', { when: (v) => Number(v.outline) > 0 }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
