'use client';

import { TextTransformShell } from '@/shells';
import { convert } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function DockerRunToCompose() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{
        label: s.outputLabel,
        filename: (options) =>
          options.direction === 'toRun' ? 'docker-run.sh' : 'docker-compose.yml',
        mime: 'text/plain',
      }}
      swap={(options) => ({ direction: options.direction === 'toRun' ? 'toCompose' : 'toRun' })}
      transform={async (input, options) => {
        const { output, notes } = await convert(input, options);
        if (notes.length === 0) return output;
        return { output, notice: { tone: 'warn', text: notes.join(' ') } };
      }}
    />
  );
}
