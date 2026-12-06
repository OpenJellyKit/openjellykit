'use client';

import { CalculatorShell } from '@/shells';
import { percentageReadout } from './logic';
import { s } from './strings';
import { fields } from './options';

export default function PercentageCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.question}
      resultTitle={s.answer}
      compute={(values) => {
        switch (values.mode) {
          case 'of':
            return percentageReadout('of', values.ofPercent, values.ofTotal);
          case 'is-what':
            return percentageReadout('is-what', values.partValue, values.partTotal);
          case 'change':
            return percentageReadout('change', values.changeFrom, values.changeTo);
          case 'adjust':
            return percentageReadout('adjust', values.adjustValue, values.adjustPercent);
        }
      }}
    />
  );
}
