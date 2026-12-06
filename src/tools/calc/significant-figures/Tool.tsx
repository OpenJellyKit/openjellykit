'use client';

import { CalculatorShell } from '@/shells';
import { sigFigReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function SignificantFigures() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.inputTitle}
      resultTitle={s.resultTitle}
      compute={sigFigReadout}
    />
  );
}
