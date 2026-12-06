'use client';

import { TextTransformShell } from '@/shells';
import { formatHashtags } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function HashtagFormatter() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder, prose: true }}
      output={{ label: s.outputLabel, filename: 'hashtags.txt', prose: true }}
      transform={(input, options) => formatHashtags(input, options)}
    />
  );
}
