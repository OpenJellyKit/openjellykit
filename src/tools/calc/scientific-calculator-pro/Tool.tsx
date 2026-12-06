'use client';

import { CalculatorShell } from '@/shells';
import { Button, type FieldState } from '@/ui';
import { KEYS } from './keys';
import { accumulate, calculate, storable, tryResult } from './logic';
import { fields } from './options';
import { s } from './strings';

const REGISTERS = [
  { key: 'a', name: 'A' },
  { key: 'b', name: 'B' },
  { key: 'c', name: 'C' },
] as const;

function Keys({ state }: { state: FieldState<typeof fields> }) {
  const { values, set } = state;
  const result = tryResult(values);
  const noResult = result === null;

  return (
    <div className="space-y-4">
      <div role="group" aria-label={s.insert} className="grid grid-cols-6 gap-1.5">
        {KEYS.map((key) => (
          <Button
            key={key.label}
            size="sm"
            variant="secondary"
            aria-label={s.insertKey(key.label)}
            className="px-1 font-mono"
            onClick={() => set('expression', values.expression + key.text)}
          >
            {key.label}
          </Button>
        ))}
      </div>
      <div role="group" aria-label={s.memory} className="flex flex-wrap gap-1.5">
        {REGISTERS.map(({ key, name }) => (
          <Button
            key={key}
            size="sm"
            disabled={noResult}
            onClick={() => result !== null && set(key, storable(result))}
          >
            {s.storeIn(name)}
          </Button>
        ))}
        <Button
          size="sm"
          disabled={noResult}
          aria-label={s.addToMLabel}
          onClick={() => result !== null && set('m', accumulate(values.m, result, 1))}
        >
          {s.addToM}
        </Button>
        <Button
          size="sm"
          disabled={noResult}
          aria-label={s.subtractFromMLabel}
          onClick={() => result !== null && set('m', accumulate(values.m, result, -1))}
        >
          {s.subtractFromM}
        </Button>
        <Button size="sm" aria-label={s.clearMLabel} onClick={() => set('m', 0)}>
          {s.clearM}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => set('expression', '')}>
          {s.clearExpression}
        </Button>
      </div>
    </div>
  );
}

export default function ScientificCalculatorPro() {
  return (
    <CalculatorShell
      fields={fields}
      layout="stack"
      formTitle={s.formTitle}
      resultTitle={s.resultTitle}
      compute={calculate}
      formExtra={(state) => <Keys state={state} />}
    />
  );
}
