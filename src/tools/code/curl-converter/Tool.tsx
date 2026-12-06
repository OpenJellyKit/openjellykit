'use client';

import { TextTransformShell } from '@/shells';
import { convertCurl } from './logic';
import { fields } from './options';
import { s } from './strings';

const FILENAMES = {
  fetch: 'request.mjs',
  axios: 'request.mjs',
  python: 'request.py',
  go: 'main.go',
  php: 'request.php',
} as const;

export default function CurlConverter() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{ label: s.resultLabel, filename: (options) => FILENAMES[options.target] }}
      transform={(input, options) => {
        const { output, notes } = convertCurl(input, options);
        return notes.length > 0
          ? { output, notice: { tone: 'warn', text: notes.join(' ') } }
          : output;
      }}
    />
  );
}
