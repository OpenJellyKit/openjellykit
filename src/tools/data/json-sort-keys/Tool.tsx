'use client';

import { TextTransformShell } from '@/shells';
import { sortJsonText } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function JsonSortKeys() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
      output={{ label: s.outputLabel, filename: 'sorted.json', mime: 'application/json' }}
      transform={(input, options) => sortJsonText(input, options)}
    />
  );
}
