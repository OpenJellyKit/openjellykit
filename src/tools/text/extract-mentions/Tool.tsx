'use client';

import { TextTransformShell } from '@/shells';
import { extractMentions } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function ExtractMentions() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder, prose: true }}
      output={{ label: s.outputLabel, filename: 'mentions.txt' }}
      transform={(input, options) => extractMentions(input, options)}
    />
  );
}
