'use client';

import { GeneratorShell } from '@/shells';
import { generateAddress } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function RandomIpMacGenerator() {
  return (
    <GeneratorShell
      fields={fields}
      noun={s.noun}
      nounPlural={s.nounPlural}
      bulk={{ default: 10, max: 500 }}
      filename="addresses.txt"
      generate={(options) => generateAddress(options)}
    />
  );
}
