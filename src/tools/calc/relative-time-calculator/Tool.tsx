'use client';

import { CalculatorShell } from '@/shells';
import { Button } from '@/ui';
import { calculate } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function RelativeTimeCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.input}
      resultTitle={s.phrase}
      compute={(values) => calculate(values)}
      formExtra={({ set }) => (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => set('target', new Date().toISOString())}>
            {s.setNow}
          </Button>
        </div>
      )}
    />
  );
}
