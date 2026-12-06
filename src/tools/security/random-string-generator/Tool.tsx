'use client';

import { GeneratorShell } from '@/shells';
import { describeStrength, generateString } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function RandomStringGenerator() {
  return (
    <GeneratorShell
      fields={fields}
      noun={s.noun}
      nounPlural={s.nounPlural}
      bulk={{ default: 1, max: 500 }}
      filename="random-strings.txt"
      generate={(options) => generateString(options)}
      detail={(_value, options) => (
        <p className="text-sm text-ink-soft">{describeStrength(options)}</p>
      )}
    />
  );
}
