'use client';

import { CalculatorShell } from '@/shells';
import { cspReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function CspGenerator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.formTitle}
      resultTitle={s.resultTitle}
      compute={(values) => cspReadout(values)}
    />
  );
}
