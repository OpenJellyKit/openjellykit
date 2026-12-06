'use client';

import { CalculatorShell } from '@/shells';
import { solveReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function LinearEquationSolver() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.inputTitle}
      resultTitle={s.resultTitle}
      compute={solveReadout}
    />
  );
}
