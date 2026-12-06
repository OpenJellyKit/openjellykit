'use client';

import { GeneratorShell } from '@/shells';
import { describeDraw, drawNumbers } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function RandomNumberGenerator() {
  return (
    <GeneratorShell
      fields={fields}
      noun={s.noun}
      nounPlural={s.nounPlural}
      bulk={false}
      persist="hash"
      filename="random-numbers.txt"
      generate={(options) => drawNumbers(options)}
      detail={(_value, options) => (
        <p className="text-[13px] text-ink-soft">{describeDraw(options)}</p>
      )}
    />
  );
}
