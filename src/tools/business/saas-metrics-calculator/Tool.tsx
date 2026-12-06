'use client';

import { CalculatorShell } from '@/shells';
import { saasReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function SaasMetricsCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.form}
      resultTitle={s.result}
      compute={saasReadout}
    />
  );
}
