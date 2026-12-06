'use client';

import { useState, type FormEvent } from 'react';
import { describeError } from '@/lib/errors';
import { CalculatorShell } from '@/shells';
import { Button, TextInput, type FieldState } from '@/ui';
import { bitsOf, chmodReadout, modeOf, parseMode } from './logic';
import { fields } from './options';
import { s } from './strings';

function SetFrom({ values, patch }: FieldState<typeof fields>) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | undefined>();

  function apply(event: FormEvent) {
    event.preventDefault();
    try {
      patch(bitsOf(parseMode(text, modeOf(values))));
      setError(undefined);
    } catch (caught) {
      setError(describeError(caught).message);
    }
  }

  return (
    <form onSubmit={apply} className="flex items-end gap-2">
      <TextInput
        label={s.setFrom}
        value={text}
        onChange={setText}
        mono
        placeholder={s.setFromPlaceholder}
        hint={s.setFromHelp}
        error={error}
        className="min-w-0 flex-1"
      />
      <Button type="submit">{s.apply}</Button>
    </form>
  );
}

export default function ChmodCalculator() {
  return (
    <CalculatorShell
      fields={fields}
      formTitle={s.formTitle}
      resultTitle={s.resultTitle}
      compute={chmodReadout}
      formExtra={(state) => <SetFrom {...state} />}
    />
  );
}
