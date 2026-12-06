'use client';

import { CalculatorShell } from '@/shells';
import { marginReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function ProfitMarginCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.form}
      resultTitle={s.result}
      compute={marginReadout}
    />
  );
}
