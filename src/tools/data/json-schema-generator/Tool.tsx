'use client';

import { TextTransformShell } from '@/shells';
import { generateSchema } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function JsonSchemaGenerator() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{ label: s.outputLabel, filename: 'schema.json', mime: 'application/schema+json' }}
      transform={(input, options) => {
        const { output, summary } = generateSchema(input, options);
        return { output, notice: { tone: 'ok', text: summary } };
      }}
    />
  );
}
