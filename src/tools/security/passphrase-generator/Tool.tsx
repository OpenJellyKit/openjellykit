'use client';

import { GeneratorShell } from '@/shells';
import { LIST_SIZE, entropyBits, generatePassphrase, strengthOf } from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

function EntropyDetail({ options }: { options: Options }) {
  const bits = entropyBits(options, LIST_SIZE);
  return (
    <div className="flex flex-col gap-1 text-[13px] text-ink-soft">
      <p className="font-medium text-ink">{s.strength(s[strengthOf(bits)])}</p>
      <p>{s.entropy(bits, LIST_SIZE)}</p>
      {options.separator === 'none' ? <p>{s.noSeparatorNote}</p> : null}
    </div>
  );
}

export default function PassphraseGenerator() {
  return (
    <GeneratorShell
      fields={fields}
      noun={s.noun}
      bulk={{ default: 1, max: 100 }}
      filename="passphrases.txt"
      generate={(options) => generatePassphrase(options)}
      detail={(_, options) => <EntropyDetail options={options} />}
    />
  );
}
