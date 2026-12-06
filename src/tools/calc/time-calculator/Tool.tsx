'use client';

import { CalculatorShell } from '@/shells';
import { Button } from '@/ui';
import { calculate } from './logic';
import { fields } from './options';
import { s } from './strings';

function nowText(): string {
  const now = new Date();
  return s.time24(now.getHours(), now.getMinutes(), 0, 0);
}

export default function TimeCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.times}
      resultTitle={s.result}
      compute={(values) => calculate(values)}
      formExtra={({ set }) => (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => set('start', nowText())}>
            {s.now}
          </Button>
        </div>
      )}
    />
  );
}
