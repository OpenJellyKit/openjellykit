'use client';

import { CalculatorShell } from '@/shells';
import { calculate } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function NumberToWords() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.number}
      resultTitle={s.inWords}
      compute={calculate}
    />
  );
}
