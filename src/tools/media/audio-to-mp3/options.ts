import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  mode: field.segmented(s.mode, { cbr: s.cbr, vbr: s.vbr }, 'cbr', { help: s.modeHelp }),
  bitrate: field.select(
    s.bitrate,
    {
      '128': s.kbps128,
      '192': s.kbps192,
      '256': s.kbps256,
      '320': s.kbps320,
    },
    '192',
    { when: (values) => values.mode === 'cbr', help: s.bitrateHelp },
  ),
  quality: field.select(
    s.quality,
    {
      '0': s.v0,
      '1': s.v1,
      '2': s.v2,
      '3': s.v3,
      '4': s.v4,
      '5': s.v5,
      '6': s.v6,
      '7': s.v7,
      '8': s.v8,
      '9': s.v9,
    },
    '2',
    { when: (values) => values.mode === 'vbr', help: s.qualityHelp },
  ),
  channels: field.segmented(
    s.channels,
    { keep: s.keepChannels, mono: s.mono, stereo: s.stereo },
    'keep',
  ),
  sampleRate: field.select(
    s.sampleRate,
    {
      original: s.original,
      '44100': s.rate441,
      '48000': s.rate48,
    },
    'original',
    { help: s.sampleRateHelp },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
