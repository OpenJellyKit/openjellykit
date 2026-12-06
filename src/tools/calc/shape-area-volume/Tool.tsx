'use client';

import { CalculatorShell } from '@/shells';
import { shapeReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function ShapeAreaVolume() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.formTitle}
      resultTitle={s.resultTitle}
      compute={shapeReadout}
    />
  );
}
