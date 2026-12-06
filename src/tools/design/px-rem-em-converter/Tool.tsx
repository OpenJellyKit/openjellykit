'use client';

import { CalculatorShell } from '@/shells';
import { convertReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function PxRemEmConverter() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.formTitle}
      resultTitle={s.resultTitle}
      compute={convertReadout}
    />
  );
}
