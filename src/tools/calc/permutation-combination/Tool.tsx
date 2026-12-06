'use client';

import { CalculatorShell } from '@/shells';
import { countReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function PermutationCombination() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.inputTitle}
      resultTitle={s.resultTitle}
      compute={countReadout}
    />
  );
}
