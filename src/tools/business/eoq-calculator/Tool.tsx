'use client';

import { CalculatorShell } from '@/shells';
import { eoqReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function EoqCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.form}
      resultTitle={s.result}
      compute={eoqReadout}
    />
  );
}
