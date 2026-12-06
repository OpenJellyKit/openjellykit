'use client';

import { CalculatorShell } from '@/shells';
import { taxReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function VatSalesTaxCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.form}
      resultTitle={s.result}
      compute={taxReadout}
    />
  );
}
