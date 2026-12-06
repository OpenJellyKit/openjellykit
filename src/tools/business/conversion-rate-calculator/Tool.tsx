'use client';

import { CalculatorShell } from '@/shells';
import { conversionReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function ConversionRateCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.form}
      resultTitle={s.result}
      compute={conversionReadout}
    />
  );
}
