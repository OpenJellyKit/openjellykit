import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  start: field.number(s.start, 0, { min: 0, max: 86_400, step: 0.1, unit: s.seconds }),
  end: field.number(s.end, 5, { min: 0, max: 86_400, step: 0.1, unit: s.seconds, help: s.endHelp }),
  fps: field.select(
    s.fps,
    {
      '5': s.fpsValue(5),
      '8': s.fpsValue(8),
      '10': s.fpsValue(10),
      '12': s.fpsValue(12),
      '15': s.fpsValue(15),
      '20': s.fpsValue(20),
      '25': s.fpsValue(25),
    },
    '10',
  ),
  width: field.number(s.width, 480, { min: 32, max: 1024, step: 1, unit: s.px, help: s.widthHelp }),
  colors: field.select(
    s.colors,
    { '256': '256', '128': '128', '64': '64', '32': '32', '16': '16' },
    '256',
  ),
  dither: field.select(
    s.dither,
    { 'floyd-steinberg': s.ditherFloyd, ordered: s.ditherOrdered, none: s.ditherNone },
    'floyd-steinberg',
  ),
  palette: field.segmented(
    s.palette,
    { 'per-frame': s.palettePerFrame, shared: s.paletteShared },
    'per-frame',
  ),
  plays: field.number(s.plays, 0, { min: 0, max: 1000, step: 1, help: s.playsHelp }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
