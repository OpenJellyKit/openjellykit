'use client';

import { CalculatorShell } from '@/shells';
import { statisticsReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function StatisticsCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.formTitle}
      resultTitle={s.resultTitle}
      persist="none"
      compute={statisticsReadout}
    />
  );
}
