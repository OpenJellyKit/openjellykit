'use client';

import { CalculatorShell } from '@/shells';
import { lookup } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function CommonPortsReference() {
  return (
    <CalculatorShell
      fields={fields}
      layout="stack"
      formTitle={s.formTitle}
      resultTitle={s.resultTitle}
      compute={lookup}
    />
  );
}
