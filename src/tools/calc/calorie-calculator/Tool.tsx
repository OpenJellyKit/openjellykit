'use client';

import { CalculatorShell } from '@/shells';
import { calorieReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function CalorieCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.formTitle}
      resultTitle={s.resultTitle}
      compute={calorieReadout}
    />
  );
}
