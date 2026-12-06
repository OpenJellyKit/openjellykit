'use client';

import { CalculatorShell } from '@/shells';
import { unitConverterReadout, type QuantityId } from './logic';
import { s } from './strings';
import { fields } from './options';

export default function UnitConverter() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.convert}
      resultTitle={s.conversions}
      compute={(values) =>
        unitConverterReadout(values.value, values.kind, values[values.kind as QuantityId])
      }
    />
  );
}
