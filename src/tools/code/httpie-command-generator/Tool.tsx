'use client';

import { CalculatorShell } from '@/shells';
import { calculate } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function HttpieCommandGenerator() {
  // Headers often hold tokens, so nothing is written to the address bar.
  return (
    <CalculatorShell
      fields={fields}
      persist="none"
      formTitle={s.formTitle}
      resultTitle={s.resultTitle}
      compute={calculate}
    />
  );
}
