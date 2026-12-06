'use client';

import { GeneratorShell } from '@/shells';
import { describeStrength, generateCode } from './logic';
import { fields } from './options';
import { s } from './strings';

// The raw codes of the set being generated, so that no code repeats within it.
// The shell asks for a set one code at a time, starting at index 0.
let taken = new Set<string>();

export default function BackupCodesGenerator() {
  return (
    <GeneratorShell
      fields={fields}
      noun={s.noun}
      nounPlural={s.nounPlural}
      bulk={{ default: 10, max: 100 }}
      filename="backup-codes.txt"
      generate={(options, index) => {
        if (index === 0) taken = new Set();
        return generateCode(options, taken);
      }}
      detail={(_code, options) => (
        <p className="text-sm text-ink-soft">{describeStrength(options)}</p>
      )}
    />
  );
}
