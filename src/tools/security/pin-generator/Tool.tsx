'use client';

import { GeneratorShell } from '@/shells';
import { describeSpace, generatePin } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function PinGenerator() {
  return (
    <GeneratorShell
      fields={fields}
      noun={s.noun}
      nounPlural={s.nounPlural}
      bulk={{ default: 1, max: 100 }}
      filename="pins.txt"
      generate={(options) => generatePin(options)}
      detail={(_pin, options) => <p className="text-sm text-ink-soft">{describeSpace(options)}</p>}
    />
  );
}
