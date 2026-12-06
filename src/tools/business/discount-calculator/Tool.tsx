'use client';

import { CalculatorShell } from '@/shells';
import { discountReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function DiscountCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.form}
      resultTitle={s.result}
      compute={discountReadout}
    />
  );
}
