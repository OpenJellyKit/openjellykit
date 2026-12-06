'use client';

import { CalculatorShell } from '@/shells';
import { roiReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function RoiCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.form}
      resultTitle={s.result}
      compute={roiReadout}
    />
  );
}
