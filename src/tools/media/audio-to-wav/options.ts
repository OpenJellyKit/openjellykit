import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  bitDepth: field.segmented(s.bitDepth, { '16': s.bits16, '24': s.bits24, '32f': s.bits32f }, '16'),
  sampleRate: field.select(
    s.sampleRate,
    {
      original: s.original,
      '8000': s.rate('8,000'),
      '16000': s.rate('16,000'),
      '22050': s.rate('22,050'),
      '32000': s.rate('32,000'),
      '44100': s.rate('44,100'),
      '48000': s.rate('48,000'),
      '96000': s.rate('96,000'),
    },
    'original',
    { help: s.sampleRateHelp },
  ),
  channels: field.segmented(
    s.channels,
    { keep: s.keepChannels, mono: s.mono, stereo: s.stereo },
    'keep',
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
