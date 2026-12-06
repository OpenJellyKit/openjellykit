'use client';

import { CalculatorShell } from '@/shells';
import { Button } from '@/ui';
import { timestampReadout } from './logic';
import { s } from './strings';
import { fields } from './options';

export default function TimestampConverter() {
  return (
    <CalculatorShell
      fields={fields}
      layout="stack"
      formTitle={s.input}
      resultTitle={s.thisMoment}
      compute={(values) => timestampReadout(values.input)}
      formExtra={({ set }) => (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => set('input', String(Math.floor(Date.now() / 1000)))}>
            {s.currentTime}
          </Button>
          <Button size="sm" onClick={() => set('input', new Date().toISOString().slice(0, 10))}>
            {s.todayAtMidnightUtc}
          </Button>
        </div>
      )}
    />
  );
}
