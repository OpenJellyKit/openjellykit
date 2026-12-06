'use client';

import { formatDate, localDate } from '@/engines/calendar-date';
import { CalculatorShell } from '@/shells';
import { Button } from '@/ui';
import { calculate } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function AddSubtractDays() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.calculation}
      resultTitle={s.result}
      compute={(values) => calculate(values)}
      formExtra={({ set }) => (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => set('start', formatDate(localDate(Date.now())))}>
            {s.today}
          </Button>
        </div>
      )}
    />
  );
}
