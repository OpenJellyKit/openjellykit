'use client';

import { TextTransformShell } from '@/shells';
import { generateMock } from './logic';
import { fields } from './options';
import { s } from './strings';

const EXTENSIONS = { json: 'json', csv: 'csv', sql: 'sql', typescript: 'ts' } as const;

export default function MockDataGenerator() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      runOnEmpty
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{
        label: s.outputLabel,
        filename: (options) => `mock-data.${EXTENSIONS[options.format]}`,
        mime: 'text/plain',
      }}
      transform={async (input, options) => {
        const { output, summary } = await generateMock(input, options);
        return { output, notice: { tone: 'ok', text: summary } };
      }}
    />
  );
}
