'use client';

import { GeneratorShell } from '@/shells';
import { Readout } from '@/ui';
import { allEncodings, generateBytes } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function RandomBytesGenerator() {
  return (
    <GeneratorShell
      fields={fields}
      noun={s.noun}
      nounPlural={s.nounPlural}
      bulk={{ default: 1, max: 100 }}
      filename="random-bytes.txt"
      generate={(options) => generateBytes(options)}
      detail={(value, options) => {
        const readout = allEncodings(value, options.encoding);
        return readout ? <Readout data={readout} /> : null;
      }}
    />
  );
}
