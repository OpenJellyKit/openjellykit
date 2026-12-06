'use client';

import { CalculatorShell } from '@/shells';
import { shoeReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function ShoeSizeConverter() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.formTitle}
      resultTitle={s.resultTitle}
      compute={shoeReadout}
    />
  );
}
