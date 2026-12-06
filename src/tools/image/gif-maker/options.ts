import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The controls. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  delay: field.number(s.delay, 500, { min: 20, max: 60_000, step: 10, unit: s.ms }),
  delays: field.text(s.delays, '', {
    mono: true,
    maxLength: 4000,
    placeholder: s.delaysPlaceholder,
    help: s.delaysHelp,
  }),
  plays: field.number(s.plays, 0, { min: 0, max: 1000, step: 1, help: s.playsHelp }),
  size: field.number(s.size, 480, { min: 16, max: 1024, step: 1, unit: s.px, help: s.sizeHelp }),
  fit: field.segmented(
    s.fit,
    { contain: s.fitContain, cover: s.fitCover, stretch: s.fitStretch },
    'contain',
  ),
  background: field.color(s.background, '#ffffff', { help: s.backgroundHelp }),
  colors: field.select(
    s.colors,
    { '256': '256', '128': '128', '64': '64', '32': '32', '16': '16', '8': '8' },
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
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
