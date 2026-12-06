'use client';

import { CalculatorShell } from '@/shells';
import { fuelReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function FuelCostCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.trip}
      resultTitle={s.cost}
      compute={(values) => fuelReadout(values)}
    />
  );
}
