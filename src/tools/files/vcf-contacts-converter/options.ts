import { field, type Fields, type FieldValues } from '@/lib/fields';
import { s } from './strings';

/** The tool's options. Kept here, free of React, so a preset route can be checked against them. */
export const fields = {
  direction: field.select(
    s.direction,
    { 'vcf-to-csv': s.vcfToCsv, 'csv-to-vcf': s.csvToVcf, 'vcf-to-vcf': s.vcfToVcf },
    'vcf-to-csv',
  ),
  dedupe: field.toggle(s.dedupe, true, { help: s.dedupeHelp }),
  version: field.segmented(s.version, { '3.0': s.v3, '4.0': s.v4 }, '3.0', {
    when: (v) => v.direction !== 'vcf-to-csv',
  }),
} satisfies Fields;

export type Options = FieldValues<typeof fields>;
