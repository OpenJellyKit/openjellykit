'use client';

import { TextTransformShell } from '@/shells';
import { generateSlugs } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function SlugGenerator() {
  return (
    <TextTransformShell
      fields={fields}
      sample={s.sample}
      input={{ label: s.inputLabel, placeholder: s.inputPlaceholder, prose: true }}
      output={{ label: s.outputLabel, filename: 'slugs.txt' }}
      transform={(input, options) => generateSlugs(input, options)}
      delayMs={60}
    />
  );
}
