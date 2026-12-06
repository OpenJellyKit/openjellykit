'use client';

import { CalculatorShell } from '@/shells';
import { quadraticReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function QuadraticEquationSolver() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.inputTitle}
      resultTitle={s.resultTitle}
      compute={quadraticReadout}
    />
  );
}
