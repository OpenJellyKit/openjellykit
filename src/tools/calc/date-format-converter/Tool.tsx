'use client';

import { CalculatorShell } from '@/shells';
import { Button } from '@/ui';
import { calculate } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function DateFormatConverter() {
  return (
    <CalculatorShell
      fields={fields}
      layout="stack"
      formTitle={s.input}
      resultTitle={s.formats}
      compute={(values) => calculate(values)}
      formExtra={({ set }) => (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => set('value', new Date().toISOString())}>
            {s.now}
          </Button>
        </div>
      )}
    />
  );
}
