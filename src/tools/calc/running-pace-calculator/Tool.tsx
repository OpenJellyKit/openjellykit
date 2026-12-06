'use client';

import { CalculatorShell } from '@/shells';
import { Button } from '@/ui';
import { paceReadout, raceDistance, RACES } from './logic';
import { fields } from './options';
import { s } from './strings';

export default function RunningPaceCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.formTitle}
      resultTitle={s.resultTitle}
      compute={paceReadout}
      formExtra={({ values, patch }) =>
        values.solve === 'distance' ? null : (
          <div className="flex flex-wrap gap-2">
            {RACES.map((race) => (
              <Button
                key={race.label}
                size="sm"
                onClick={() => patch({ distance: raceDistance(race.km, values.distanceUnit) })}
              >
                {race.label}
              </Button>
            ))}
          </div>
        )
      }
    />
  );
}
