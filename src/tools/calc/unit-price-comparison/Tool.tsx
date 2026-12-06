'use client';

import { CalculatorShell } from '@/shells';
import { packsFromOptions, unitPriceReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function UnitPriceComparison() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.packs}
      resultTitle={s.verdict}
      compute={(values) => unitPriceReadout(packsFromOptions(values), values.per)}
    />
  );
}
