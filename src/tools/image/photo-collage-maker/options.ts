import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  layout: field.segmented(
    s.layout,
    { grid: s.grid, mosaic: s.mosaic, feature: s.feature, scatter: s.scatter },
    'grid',
    { help: s.layoutHelp },
  ),
  columns: field.number(s.columns, 0, {
    min: 0,
    max: 12,
    step: 1,
    help: s.columnsHelp,
    when: (v) => v.layout === 'grid' || v.layout === 'scatter',
  }),
  shape: field.select(
    s.shape,
    {
      '1:1': s.square,
      '4:5': s.portrait45,
      '3:4': s.portrait34,
      '2:3': s.portrait23,
      '9:16': s.story,
      '4:3': s.landscape43,
      '3:2': s.landscape32,
      '16:9': s.wide,
    },
    '1:1',
    { help: s.shapeHelp },
  ),
  width: field.number(s.width, 2000, { min: 300, max: 8000, step: 10, unit: s.px }),
  fit: field.segmented(s.fit, { cover: s.cover, contain: s.contain }, 'cover', {
    when: (v) => v.layout === 'grid' || v.layout === 'feature',
  }),
  spacing: field.number(s.spacing, 16, { min: 0, max: 400, step: 1, unit: s.px }),
  margin: field.number(s.margin, 32, { min: 0, max: 800, step: 1, unit: s.px }),
  radius: field.number(s.radius, 0, { min: 0, max: 400, step: 1, unit: s.px }),
  border: field.number(s.border, 0, { min: 0, max: 200, step: 1, unit: s.px }),
  borderColor: field.color(s.borderColor, '#ffffff', { when: (v) => Number(v.border) > 0 }),
  tilt: field.slider(
    s.tilt,
    8,
    { min: 0, max: 30, step: 1, unit: s.degrees },
    { when: (v) => v.layout === 'scatter' },
  ),
  seed: field.number(s.seed, 1, {
    min: 1,
    max: 9999,
    step: 1,
    help: s.seedHelp,
    when: (v) => v.layout === 'scatter',
  }),
  format: field.segmented(s.format, { jpeg: 'JPEG', png: 'PNG' }, 'jpeg'),
  quality: field.slider(
    s.quality,
    90,
    { min: 1, max: 100, step: 1, unit: '%' },
    { when: (v) => v.format === 'jpeg' },
  ),
  transparent: field.toggle(s.transparent, false, { when: (v) => v.format === 'png' }),
  background: field.color(s.background, '#ffffff', {
    when: (v) => v.format === 'jpeg' || !v.transparent,
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
