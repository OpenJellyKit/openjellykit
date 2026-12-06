'use client';

import { TextTransformShell } from '@/shells';
import { transform } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function VcfContactsConverter() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{
        label: s.outputLabel,
        filename: (o) => (o.direction === 'vcf-to-csv' ? 'contacts.csv' : 'contacts.vcf'),
      }}
      swap={(o) =>
        o.direction === 'vcf-to-csv'
          ? { direction: 'csv-to-vcf' }
          : o.direction === 'csv-to-vcf'
            ? { direction: 'vcf-to-csv' }
            : {}
      }
      transform={(input, options) => transform(input, options)}
    />
  );
}
