'use client';

import { CalculatorShell } from '@/shells';
import { notationReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function ScientificNotation() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.inputTitle}
      resultTitle={s.resultTitle}
      compute={notationReadout}
    />
  );
}
