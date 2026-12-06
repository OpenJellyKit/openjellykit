'use client';

import { CalculatorShell } from '@/shells';
import { moduloReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function ModuloCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.inputTitle}
      resultTitle={s.resultTitle}
      compute={moduloReadout}
    />
  );
}
