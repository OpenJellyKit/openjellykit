'use client';

import { CalculatorShell } from '@/shells';
import { goldenReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function GoldenRatioCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.formTitle}
      resultTitle={s.resultTitle}
      compute={goldenReadout}
    />
  );
}
