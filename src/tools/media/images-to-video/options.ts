import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  seconds: field.number(s.secondsPerImage, 3, { min: 0.5, max: 30, step: 0.5, unit: 's' }),
  transition: field.select(
    s.transition,
    { none: s.noTransition, fade: s.crossFade, dip: s.dip, slide: s.slide },
    'fade',
  ),
  transitionSeconds: field.number(s.transitionSeconds, 0.8, {
    min: 0.1,
    max: 3,
    step: 0.1,
    unit: 's',
    help: s.transitionHelp,
    when: (values) => values.transition !== 'none',
  }),
  fit: field.segmented(s.fit, { contain: s.fitWhole, cover: s.fitFill }, 'contain'),
  background: field.color(s.background, '#000000'),
  size: field.select(
    s.size,
    {
      'landscape-1080': s.landscape1080,
      'landscape-720': s.landscape720,
      'portrait-1080': s.portrait1080,
      'square-1080': s.square1080,
    },
    'landscape-1080',
  ),
  frameRate: field.segmented(s.frameRate, { '24': '24', '25': '25', '30': '30', '60': '60' }, '30'),
  format: field.segmented(s.format, { mp4: s.mp4, webm: s.webm }, 'mp4'),
  quality: field.segmented(
    s.quality,
    { small: s.small, standard: s.standard, high: s.high },
    'standard',
  ),
  musicFit: field.segmented(s.musicFit, { loop: s.loop, once: s.once }, 'loop', {
    help: s.musicFitHelp,
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
