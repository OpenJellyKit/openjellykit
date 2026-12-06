'use client';

import { CalculatorShell } from '@/shells';
import { logarithmReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function LogarithmCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.inputTitle}
      resultTitle={s.resultTitle}
      compute={logarithmReadout}
    />
  );
}
