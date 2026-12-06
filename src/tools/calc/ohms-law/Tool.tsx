'use client';

import { CalculatorShell } from '@/shells';
import { Button } from '@/ui';
import { calculate } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function OhmsLaw() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.input}
      resultTitle={s.result}
      compute={calculate}
      formExtra={({ patch }) => (
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            onClick={() => patch({ voltage: '', current: '', resistance: '', power: '' })}
          >
            {s.clear}
          </Button>
        </div>
      )}
    />
  );
}
