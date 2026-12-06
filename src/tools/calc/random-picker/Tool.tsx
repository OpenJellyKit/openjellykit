'use client';

import { GeneratorShell } from '@/shells';
import { describePick, runPicker } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function RandomPicker() {
  return (
    <GeneratorShell
      fields={fields}
      noun={s.noun}
      nounPlural={s.nounPlural}
      bulk={false}
      filename="picked.txt"
      generate={(options) => runPicker(options)}
      detail={(_value, options) => (
        <p className="text-[13px] text-ink-soft">{describePick(options)}</p>
      )}
    />
  );
}
