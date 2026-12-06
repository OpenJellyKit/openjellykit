'use client';

import { GeneratorShell } from '@/shells';
import { generateName } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function RandomNameGenerator() {
  return (
    <GeneratorShell
      fields={fields}
      noun={s.noun}
      bulk={{ default: 10, max: 1000 }}
      persist="hash"
      filename="names.txt"
      generate={(options) => generateName(options)}
      detail={() => <p className="text-[13px] text-ink-soft">{s.madeUp}</p>}
    />
  );
}
