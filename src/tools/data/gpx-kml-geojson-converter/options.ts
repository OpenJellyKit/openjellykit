import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

export const OUTPUT_FORMAT_LABELS = {
  geojson: s.formatGeojson,
  gpx: s.formatShortGpx,
  kml: s.formatShortKml,
  csv: s.formatCsv,
} as const;

export type OutputFormat = keyof typeof OUTPUT_FORMAT_LABELS;

export const PRECISION_LABELS = {
  full: s.precisionFull,
  '4': s.precision4,
  '5': s.precision5,
  '6': s.precision6,
  '7': s.precision7,
} as const;

export type PrecisionChoice = keyof typeof PRECISION_LABELS;

export const fields = {
  targetFormat: field.select(s.targetFormatLabel, OUTPUT_FORMAT_LABELS, 'geojson'),
  precision: field.select(s.precisionLabel, PRECISION_LABELS, '6'),
  pretty: field.toggle(s.prettyLabel, true),
  includeElevation: field.toggle(s.includeElevationLabel, true),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
