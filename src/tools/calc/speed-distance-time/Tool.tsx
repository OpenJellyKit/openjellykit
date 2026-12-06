'use client';

import { CalculatorShell } from '@/shells';
import { tripReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function SpeedDistanceTime() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.formTitle}
      resultTitle={s.resultTitle}
      compute={tripReadout}
    />
  );
}
