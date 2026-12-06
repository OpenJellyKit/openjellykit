'use client';

import { Calculator, Sparkles, Trash2 } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { cx } from '@/lib/cx';
import { ToolError } from '@/lib/errors';
import { createWorkerClient } from '@/lib/worker';
import {
  Button,
  Card,
  CopyButton,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  IconButton,
  Pane,
  TextInput,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useLiveResult,
} from '@/ui';
import type { CalcWorkerApi } from './calc.worker';
import { KEYS, type Key } from './keys';
import type { Answer, Evaluation } from './logic';
import { fields, type AngleUnit } from './options';
import { s } from './strings';

/*
 * A keypad, a live result and a history tape do not fit any shell, so this
 * tool is composed from the kit (see text/text-diff). Expressions are
 * evaluated in a worker with a time limit: whatever is typed, the page never
 * freezes, and a calculation that runs too long is stopped.
 */

const worker = createWorkerClient<CalcWorkerApi>(
  () => new Worker(new URL('./calc.worker.ts', import.meta.url), { type: 'module' }),
);

const TIME_LIMIT_MS = 5000;
const HISTORY_SIZE = 50;
const INPUT_ID = 'scientific-calculator-expression';
const MAX_INPUT = 300;

async function evaluate(
  expression: string,
  angle: AngleUnit,
  ans: Answer | null,
  signal?: AbortSignal,
): Promise<Evaluation> {
  const controller = new AbortController();
  const stop = () => controller.abort();
  signal?.addEventListener('abort', stop, { once: true });
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, TIME_LIMIT_MS);
  try {
    return await worker.run(
      (api) => api.evaluateExpression(expression, angle, ans),
      controller.signal,
    );
  } catch (error) {
    if (timedOut) throw new ToolError(s.timeout);
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
}

type Entry = { expression: string; result: string };

export default function ScientificCalculator() {
  const { values, set } = useFieldValues(fields, { persist: 'hash' });
  const { checkText } = useInputLimits();
  const [expression, setExpression] = useState('');
  const [ans, setAns] = useState<Answer | null>(null);
  const [history, setHistory] = useState<Entry[]>([]);
  const [committed, setCommitted] = useState<Entry | null>(null);
  const [commitError, setCommitError] = useState<unknown>(null);
  const [refusal, setRefusal] = useState<ToolError | null>(null);
  const caret = useRef<number | null>(null);

  const job = useMemo(
    () => ({ expression, angle: values.angle, ans }),
    [expression, values.angle, ans],
  );
  const { outcome, pending } = useLiveResult(
    job,
    async (current, signal) =>
      current.expression.trim() === ''
        ? null
        : evaluate(current.expression, current.angle, current.ans, signal),
    150,
  );

  function change(next: string) {
    const tooLarge = checkText(next);
    setRefusal(tooLarge);
    if (tooLarge) return;
    setExpression(next);
    setCommitError(null);
  }

  function rememberCaret(target: EventTarget) {
    if (target instanceof HTMLInputElement) caret.current = target.selectionStart;
  }

  function insert(text: string, afterAnswer: boolean) {
    const base = expression === '' && afterAnswer && ans ? 'ans' : '';
    const at = Math.min(caret.current ?? expression.length, expression.length);
    const next = expression.slice(0, at) + base + text + expression.slice(at);
    if (next.length > MAX_INPUT) return;
    caret.current = at + base.length + text.length;
    change(next);
  }

  async function commit() {
    const current = expression.trim();
    if (current === '') return;
    try {
      const result = await evaluate(current, values.angle, ans);
      const entry = { expression: current, result: result.text };
      setHistory((previous) => [entry, ...previous].slice(0, HISTORY_SIZE));
      setCommitted(entry);
      setAns(result.answer);
      setExpression('');
      setCommitError(null);
      caret.current = null;
    } catch (error) {
      setCommitError(error);
    }
  }

  function press(key: Key) {
    if ('insert' in key.action) {
      insert(key.action.insert, key.action.afterAnswer ?? false);
      return;
    }
    switch (key.action.command) {
      case 'clear':
        change('');
        caret.current = null;
        return;
      case 'back': {
        const at = Math.min(caret.current ?? expression.length, expression.length);
        if (at === 0) return;
        caret.current = at - 1;
        change(expression.slice(0, at - 1) + expression.slice(at));
        return;
      }
      case 'equals':
        void commit();
        return;
    }
  }

  const live = expression.trim() !== '' && outcome?.ok ? outcome.value : null;
  const error =
    commitError ?? (expression.trim() !== '' && outcome && !outcome.ok ? outcome.error : null);
  const shown = live
    ? { expression, result: live.text, complex: live.complex }
    : expression.trim() === '' && committed
      ? { ...committed, complex: false }
      : null;

  return (
    <ToolLayout>
      <Card className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 py-3">
        <FieldsForm fields={fields} values={values} onChange={set} layout="row" />
        <IconButton
          label={s.example}
          icon={<Sparkles aria-hidden="true" />}
          onClick={() => {
            caret.current = null;
            change(s.sample);
          }}
        />
      </Card>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex min-w-0 flex-col gap-4">
          <Pane title={s.result}>
            <TextInput
              id={INPUT_ID}
              label={s.expression}
              mono
              value={expression}
              maxLength={MAX_INPUT}
              placeholder={s.expressionPlaceholder}
              hint={s.expressionHint}
              autoComplete="off"
              enterKeyHint="done"
              onChange={change}
              onSelect={(event) => rememberCaret(event.target)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  void commit();
                } else if (event.key === 'Escape') {
                  caret.current = null;
                  change('');
                }
              }}
            />
            <div className="mt-4 min-h-16" aria-live="polite">
              {shown ? (
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-mono text-sm break-all text-ink-faint">{shown.expression}</p>
                    <output
                      htmlFor={INPUT_ID}
                      className="block font-mono text-2xl font-medium break-all text-ink tabular"
                    >
                      {shown.result}
                    </output>
                    {shown.complex ? (
                      <p className="mt-1 text-xs text-ink-soft">{s.complexNote}</p>
                    ) : null}
                  </div>
                  <CopyButton text={shown.result} what={s.copyResult} />
                </div>
              ) : pending && expression.trim() !== '' ? (
                <p className="text-sm text-ink-faint">{s.calculating}</p>
              ) : expression.trim() === '' ? (
                <p className="text-sm text-ink-faint">{s.emptyText}</p>
              ) : null}
            </div>
            {refusal ? <ErrorNotice error={refusal} /> : null}
            {error && !live ? <ErrorNotice error={error} /> : null}
          </Pane>

          <Pane title={s.keypad}>
            <div className="grid grid-cols-5 gap-1.5">
              {KEYS.map((key) => (
                <Button
                  key={key.name}
                  variant={key.primary ? 'primary' : 'secondary'}
                  size="md"
                  aria-label={key.name}
                  title={key.name}
                  className={cx('min-h-11 px-1 font-mono', key.wide && 'col-span-3')}
                  onClick={() => press(key)}
                >
                  {key.label}
                </Button>
              ))}
            </div>
          </Pane>
        </div>

        <Pane
          title={s.history}
          actions={
            <IconButton
              label={s.clearHistory}
              icon={<Trash2 aria-hidden="true" />}
              disabled={history.length === 0}
              onClick={() => setHistory([])}
            />
          }
        >
          {history.length === 0 ? (
            <EmptyState icon={<Calculator aria-hidden="true" />} title={s.historyTitle}>
              {s.historyEmpty}
            </EmptyState>
          ) : (
            <ol className="flex flex-col gap-1">
              {history.map((entry, index) => (
                <li key={`${history.length - index}`}>
                  <button
                    type="button"
                    aria-label={s.reuse(entry.expression, entry.result)}
                    className="w-full rounded-md px-2 py-1.5 text-left hover:bg-sunken focus-visible:outline-2 focus-visible:outline-accent"
                    onClick={() => {
                      caret.current = null;
                      change(entry.expression);
                    }}
                  >
                    <span className="block font-mono text-xs break-all text-ink-faint">
                      {entry.expression}
                    </span>
                    <span className="block font-mono text-sm break-all text-ink">
                      {entry.result}
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </Pane>
      </div>
    </ToolLayout>
  );
}
