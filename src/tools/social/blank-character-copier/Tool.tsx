'use client';

import { GeneratorShell } from '@/shells';
import { Readout } from '@/ui';
import { blankText, describe } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function BlankCharacterCopier() {
  return (
    <GeneratorShell
      fields={fields}
      noun={s.noun}
      bulk={false}
      filename="blank.txt"
      generate={(options) => blankText(options)}
      detail={(value, options) => <Readout data={describe(value, options)} />}
    />
  );
}
