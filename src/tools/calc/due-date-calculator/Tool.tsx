'use client';

import { formatDate, localDate } from '@/engines/calendar-date';
import { CalculatorShell } from '@/shells';
import { Button } from '@/ui';
import { calculate } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function DueDateCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.formTitle}
      resultTitle={s.resultTitle}
      compute={(values) => calculate(values)}
      formExtra={({ set }) => (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => set('asOf', formatDate(localDate(Date.now())))}>
            {s.today}
          </Button>
        </div>
      )}
    />
  );
}
