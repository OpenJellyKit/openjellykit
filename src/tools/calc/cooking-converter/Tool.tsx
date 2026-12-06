'use client';

import { CalculatorShell } from '@/shells';
import { cookingReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function CookingConverter() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.formTitle}
      resultTitle={s.resultTitle}
      compute={cookingReadout}
    />
  );
}
