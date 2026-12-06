'use client';

import { GeneratorShell } from '@/shells';
import { Readout } from '@/ui';
import { collisionReadout, generateId } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function NanoidGenerator() {
  return (
    <GeneratorShell
      fields={fields}
      noun={s.noun}
      nounPlural={s.nounPlural}
      bulk={{ default: 1, max: 500 }}
      filename="ids.txt"
      generate={(options) => generateId(options)}
      detail={(_value, options) => <Readout data={collisionReadout(options)} />}
    />
  );
}
