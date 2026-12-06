'use client';

import { TextTransformShell } from '@/shells';
import { extractHashtags } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function ExtractHashtags() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder, prose: true }}
      output={{ label: s.outputLabel, filename: 'hashtags.txt' }}
      transform={(input, options) => extractHashtags(input, options)}
    />
  );
}
