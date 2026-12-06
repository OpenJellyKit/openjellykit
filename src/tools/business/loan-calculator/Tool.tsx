'use client';

import { CalculatorShell } from '@/shells';
import { loanReadout } from './logic';
import { s } from './strings';
import { fields } from './options';

export default function LoanCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.loan}
      resultTitle={s.repayments}
      compute={loanReadout}
    />
  );
}
