'use client';

import { CalculatorShell } from '@/shells';
import { calculate } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function CssSpecificityCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      layout="stack"
      formTitle={s.formTitle}
      resultTitle={s.resultTitle}
      compute={calculate}
    />
  );
}
