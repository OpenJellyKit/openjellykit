import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  mode: field.segmented(
    s.mode,
    { smaller: s.smaller, balanced: s.balanced, better: s.better, size: s.target },
    'balanced',
    { help: s.modeHelp },
  ),
  targetMb: field.number(s.targetMb, 8, {
    min: 0.1,
    max: 4096,
    step: 0.1,
    unit: s.megabytes,
    help: s.targetHelp,
    when: (values) => values.mode === 'size',
  }),
  maxSide: field.select(
    s.maxSide,
    { keep: s.keepSize, '1080': s.side1080, '720': s.side720, '480': s.side480, '360': s.side360 },
    'keep',
    { help: s.maxSideHelp },
  ),
  maxRate: field.select(
    s.maxRate,
    { keep: s.keepRate, '30': s.rate30, '24': s.rate24, '15': s.rate15 },
    'keep',
    { help: s.maxRateHelp },
  ),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
