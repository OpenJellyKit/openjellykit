'use client';

import { CalculatorShell } from '@/shells';
import { calculate } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function IpRangeToCidr() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.range}
      resultTitle={s.blocksTitle}
      compute={calculate}
    />
  );
}
