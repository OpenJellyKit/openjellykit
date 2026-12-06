import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const fields = {
  severity: field.slider(
    s.severity,
    100,
    { min: 10, max: 100, step: 10, unit: '%' },
    { help: s.severityHelp },
  ),
  size: field.segmented(s.paneSize, { '480': s.small, '720': s.medium, '1024': s.large }, '720'),
  original: field.toggle(s.showOriginal, true),
  labels: field.toggle(s.labels, true),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
