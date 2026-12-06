'use client';

import { GeneratorShell } from '@/shells';
import { describeDice, roll } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function DiceRoller() {
  return (
    <GeneratorShell
      fields={fields}
      noun={s.noun}
      nounPlural={s.nounPlural}
      bulk={{ default: 1, max: 100 }}
      persist="hash"
      filename="rolls.txt"
      generate={(options) => roll(options)}
      detail={(_value, options) => {
        const text = describeDice(options);
        return text ? <p className="text-[13px] text-ink-soft">{text}</p> : null;
      }}
    />
  );
}
