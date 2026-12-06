'use client';

import { Eraser, Sparkles, Type } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { ToolError } from '@/lib/errors';
import {
  Card,
  CopyButton,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  IconButton,
  Notice,
  Pane,
  TextArea,
  ToolLayout,
  useDebouncedValue,
  useFieldValues,
  useInputLimits,
} from '@/ui';
import { renderStyles } from './logic';
import { fields } from './options';
import { s } from './strings';

/*
 * One input and a list of results, each with its own copy button: no shell
 * has that shape, so the tool is composed from the kit. useFieldValues is what
 * lets the style routes (bold, cursive, upside down…) open it on their group.
 */
export default function FancyTextGenerator() {
  const { values, set } = useFieldValues(fields);
  const { checkText } = useInputLimits();
  const [text, setText] = useState('');
  const [refusal, setRefusal] = useState<ToolError | null>(null);
  const settled = useDebouncedValue(text, 80);
  const results = useMemo(() => renderStyles(settled, values.group), [settled, values.group]);

  function take(next: string) {
    const tooLarge = checkText(next);
    setRefusal(tooLarge);
    if (!tooLarge) setText(next);
  }

  return (
    <ToolLayout>
      <Card className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 py-3">
        <FieldsForm fields={fields} values={values} onChange={set} layout="row" />
        <div className="flex items-center gap-0.5">
          <IconButton
            label={s.loadSample}
            icon={<Sparkles aria-hidden="true" />}
            onClick={() => take(s.sample)}
          />
          <IconButton
            label={s.clear}
            icon={<Eraser aria-hidden="true" />}
            disabled={!text}
            onClick={() => {
              setText('');
              setRefusal(null);
            }}
          />
        </div>
      </Card>

      <Pane title={s.inputLabel} flush>
        <TextArea
          label={s.inputLabel}
          hideLabel
          bare
          value={text}
          onChange={take}
          placeholder={s.inputPlaceholder}
          className="h-28"
        />
      </Pane>

      {refusal ? <ErrorNotice error={refusal} /> : null}

      <Notice tone="info">{s.readerWarning}</Notice>

      <Pane title={s.results}>
        <p role="status" className="sr-only">
          {results.length ? s.ready(results.length) : ''}
        </p>
        {results.length ? (
          <ul aria-label={s.results} className="divide-y divide-line">
            {results.map((result) => (
              <li key={result.style} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-ink-soft">{s[result.style]}</p>
                  <p className="mt-1 text-lg break-words whitespace-pre-wrap text-ink">
                    {result.text}
                  </p>
                  {result.keptAsTyped.length ? (
                    <p className="mt-1 text-xs text-ink-faint">
                      {s.keptAsTyped(result.keptAsTyped)}
                    </p>
                  ) : null}
                </div>
                <CopyButton text={result.text} what={s[result.style]} />
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={<Type aria-hidden="true" />} title={s.nothingYet}>
            {s.typeSomething}
          </EmptyState>
        )}
      </Pane>
    </ToolLayout>
  );
}
