'use client';

import { localZone } from '@/engines/time-zones';
import { CalculatorShell } from '@/shells';
import { Button } from '@/ui';
import { convert, nowIn } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function TimeZoneConverter() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.formTitle}
      resultTitle={s.resultTitle}
      compute={convert}
      formExtra={({ values, patch }) => (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => patch(nowIn(values.from, Date.now()))}>
            {s.now}
          </Button>
          <Button
            size="sm"
            onClick={() => {
              const zone = localZone();
              if (fields.from.options.some((option) => option.value === zone)) {
                patch({ from: zone });
              }
            }}
          >
            {s.myZone}
          </Button>
        </div>
      )}
    />
  );
}
