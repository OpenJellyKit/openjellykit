'use client';

import { formatDate, localDate } from '@/engines/calendar-date';
import { CalculatorShell } from '@/shells';
import { Button } from '@/ui';
import { calculate } from './logic';
import { fields } from './options';
import { s } from './strings';

const today = () => formatDate(localDate(Date.now()));

export default function DateDifferenceCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.dates}
      resultTitle={s.difference}
      compute={(values) => calculate(values)}
      formExtra={({ values, set, patch }) => (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => set('start', today())}>
            {s.startToday}
          </Button>
          <Button size="sm" onClick={() => set('end', today())}>
            {s.endToday}
          </Button>
          <Button size="sm" onClick={() => patch({ start: values.end, end: values.start })}>
            {s.swap}
          </Button>
        </div>
      )}
    />
  );
}
