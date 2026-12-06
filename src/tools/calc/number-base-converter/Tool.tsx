'use client';

import { CalculatorShell } from '@/shells';
import { calculate } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function NumberBaseConverter() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.convert}
      resultTitle={s.inEveryBase}
      compute={calculate}
    />
  );
}
