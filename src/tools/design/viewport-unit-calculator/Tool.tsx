'use client';

import { CalculatorShell } from '@/shells';
import { Button } from '@/ui';
import { COMMON_VIEWPORTS, viewportReadout } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function ViewportUnitCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.formTitle}
      resultTitle={s.resultTitle}
      compute={viewportReadout}
      formExtra={({ values, patch }) => (
        <div role="group" aria-label={s.commonViewports} className="flex flex-col gap-2">
          <span className="text-sm font-medium text-ink">{s.commonViewports}</span>
          <div className="flex flex-wrap gap-2">
            {COMMON_VIEWPORTS.map(({ key, width, height }) => {
              const active = values.width === width && values.height === height;
              return (
                <Button
                  key={key}
                  size="sm"
                  variant={active ? 'primary' : 'secondary'}
                  aria-pressed={active}
                  onClick={() => patch({ width, height })}
                >
                  {s.viewportButton(s[key], width, height)}
                </Button>
              );
            })}
          </div>
        </div>
      )}
    />
  );
}
