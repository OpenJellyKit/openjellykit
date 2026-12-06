import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

const shortensPauses = (values: Record<string, unknown>) => values.scope === 'all';

export const fields = {
  scope: field.segmented(s.scope, { all: s.scopeAll, edges: s.scopeEdges }, 'all'),
  thresholdDb: field.number(s.threshold, -45, {
    min: -90,
    max: -10,
    step: 1,
    unit: s.db,
    help: s.thresholdHelp,
  }),
  minSilence: field.number(s.minSilence, 0.6, {
    min: 0.05,
    max: 60,
    step: 0.05,
    unit: s.seconds,
    help: s.minSilenceHelp,
    when: shortensPauses,
  }),
  keep: field.number(s.keep, 0.25, {
    min: 0,
    max: 10,
    step: 0.05,
    unit: s.seconds,
    help: s.keepHelp,
    when: shortensPauses,
  }),
  bitDepth: field.select(s.bitDepth, { '16': s.bits16, '24': s.bits24, '32f': s.bits32f }, '16'),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
