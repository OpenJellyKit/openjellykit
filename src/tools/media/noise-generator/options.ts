import { field, type Fields, type FieldValues } from '@/lib/fields';
import { MAX_EXPORT_SECONDS } from './limits';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  color: field.segmented(s.color, { white: s.white, pink: s.pink, brown: s.brown }, 'pink'),
  volume: field.slider(s.volume, 50, { min: 0, max: 100, step: 1, unit: s.percent }),
  stereo: field.toggle(s.stereo, true, { help: s.stereoHelp }),
  timer: field.select(
    s.timer,
    {
      '0': s.timerOff,
      '5': s.minutes(5),
      '15': s.minutes(15),
      '30': s.minutes(30),
      '45': s.minutes(45),
      '60': s.minutes(60),
      '90': s.minutes(90),
      '120': s.minutes(120),
    },
    '0',
  ),
  exportSeconds: field.number(s.exportLength, 60, {
    min: 1,
    max: MAX_EXPORT_SECONDS,
    step: 1,
    unit: s.seconds,
  }),
  sampleRate: field.select(s.sampleRate, { '44100': s.rate44, '48000': s.rate48 }, '48000'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
