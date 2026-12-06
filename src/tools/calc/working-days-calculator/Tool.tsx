'use client';

import { CalculatorShell } from '@/shells';
import { Button } from '@/ui';
import { calculate, holidayListText } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function WorkingDaysCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.period}
      resultTitle={s.workingDays}
      compute={(values) => calculate(values)}
      formExtra={({ values, patch }) => {
        const text = holidayListText(values);
        return (
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              disabled={text === undefined}
              onClick={() => {
                if (text !== undefined) patch({ holidays: text, country: 'none' });
              }}
            >
              {s.copyIntoList}
            </Button>
          </div>
        );
      }}
    />
  );
}
