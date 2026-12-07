'use client';

import { RefreshCw } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import type { Fields, FieldValues } from '@/lib/fields';
import { s } from '@/strings/shells/generator';
import {
  Button,
  CopyButton,
  DownloadButton,
  ErrorNotice,
  FieldsForm,
  LazyResultBar,
  StandingResult,
  NumberInput,
  Pane,
  preloadResultBar,
  TextArea,
  ToolLayout,
  useFieldValues,
  useLiveResult,
  useRunShortcut,
  useToolRuntime,
} from '@/ui';

type NoFields = Record<never, never>;

export type GeneratorShellProps<F extends Fields = NoFields> = {
  /**
   * Produces one value. Called once per item with its index. Use
   * `crypto.getRandomValues` for anything that must be unpredictable.
   */
  generate: (options: FieldValues<F>, index: number) => string | Promise<string>;
  /** Option fields, as a module-level constant. */
  fields?: F;
  /**
   * Values the options start from instead of their defaults. On a preset
   * route the preset's values are applied on top of these.
   */
  initialValues?: Partial<FieldValues<F>>;
  /** What one result is called, lowercase singular: "password", "UUID". */
  noun?: string;
  /** Plural of `noun` when it is not just "+s". */
  nounPlural?: string;
  /** Bulk generation. Pass `false` for tools that only ever make one value. */
  bulk?: { default?: number; max?: number } | false;
  /** File name for "Download". Default "generated.txt". */
  filename?: string;
  /** Extra detail about the first value, e.g. a strength meter. */
  detail?: (value: string, options: FieldValues<F>) => ReactNode;
  /**
   * What the result bar says was made, when the tool can say more than a
   * count: "20-character password · letters, digits and symbols". Called with
   * the values and the options that made them. Default "Generated 5 UUIDs".
   */
  headline?: (values: readonly string[], options: FieldValues<F>) => string;
  /** Keep the options in the URL hash so a setup can be bookmarked. Default 'none'. */
  persist?: 'hash' | 'none';
};

const NO_FIELDS: Fields = {};
const LIST_LIMIT = 24;

/**
 * Shell for tools that create values from options: ids, passwords, placeholder
 * text, random data. Provides the options panel, regenerate, bulk generation,
 * per-item copy, and under the values the result bar: Save, Copy, and Share
 * where the browser has a share sheet.
 */
export function GeneratorShell<F extends Fields = NoFields>({
  generate,
  fields,
  initialValues,
  noun = s.defaultNoun,
  nounPlural,
  bulk = { default: 1, max: 500 },
  filename = 'generated.txt',
  detail,
  headline,
  persist = 'none',
}: GeneratorShellProps<F>) {
  const definition = (fields ?? NO_FIELDS) as F;
  const { values, set } = useFieldValues(definition, { persist, initialValues });
  const runtime = useToolRuntime();
  const maxCount = bulk ? (bulk.max ?? 500) : 1;
  const [count, setCount] = useState(bulk ? (bulk.default ?? 1) : 1);
  const [round, setRound] = useState(0);
  const amount = Math.min(maxCount, Math.max(1, Math.floor(count) || 1));

  const job = useMemo(() => ({ values, amount, round }), [values, amount, round]);
  const { outcome } = useLiveResult(
    job,
    async (current, signal) => {
      const results: string[] = [];
      for (let index = 0; index < current.amount; index += 1) {
        signal.throwIfAborted();
        const value = await generate(current.values, index);
        signal.throwIfAborted();
        results.push(value);
      }
      return results;
    },
    0,
  );

  const results = outcome?.ok ? outcome.value : [];
  const error = outcome && !outcome.ok ? outcome.error : undefined;
  const joined = results.join('\n');
  const plural = nounPlural ?? s.pluralOf(noun);
  const first = results[0];
  const hasFields = Boolean(fields && Object.keys(fields).length > 0);
  const generateLabel = amount === 1 ? s.generateOne(noun) : s.generateMany(amount, plural);
  const hasResult = results.length > 0 && error === undefined;
  const barHeadline = headline
    ? headline(results, values)
    : s.announce(results.length, noun, plural);

  function regenerate() {
    // Asked for by hand: the bar that holds the result is worth fetching now.
    preloadResultBar();
    setRound((current) => current + 1);
  }
  const runKeys = useRunShortcut(regenerate);

  return (
    <ToolLayout className="lg:grid lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] lg:items-start">
      <Pane title={s.optionsTitle}>
        <div className="flex flex-col gap-4">
          {hasFields ? (
            <FieldsForm
              fields={definition}
              values={values}
              onChange={(key, value) => {
                preloadResultBar();
                set(key, value);
              }}
              layout="stack"
            />
          ) : null}
          {bulk ? (
            <NumberInput
              label={s.howMany}
              value={count}
              min={1}
              max={maxCount}
              step={1}
              onChange={(next) => {
                preloadResultBar();
                setCount(next);
              }}
              hint={s.upTo(maxCount)}
            />
          ) : null}
          <Button
            // Once there is a value, saving it is the one filled button on the page.
            variant={hasResult ? 'secondary' : 'primary'}
            size="lg"
            icon={<RefreshCw aria-hidden="true" />}
            aria-keyshortcuts="Control+Enter Meta+Enter"
            title={runKeys ? s.withShortcut(generateLabel, runKeys) : undefined}
            onClick={regenerate}
            className="w-full"
          >
            {generateLabel}
          </Button>
        </div>
      </Pane>

      <div className="flex min-w-0 flex-col gap-4">
        <Pane title={s.yours(amount === 1 ? noun : plural)} flush>
          {error !== undefined ? (
            <div className="p-3">
              <ErrorNotice error={error} />
            </div>
          ) : amount === 1 ? (
            <div className="flex flex-col gap-4 p-4">
              <output
                aria-label={s.generated(noun)}
                className="block min-h-14 rounded-md border border-line bg-sunken px-4 py-3.5 font-mono text-lg leading-snug break-all text-ink select-all"
              >
                {first ?? ''}
              </output>
              {first !== undefined && detail ? detail(first, values) : null}
            </div>
          ) : results.length <= LIST_LIMIT ? (
            <ol className="divide-y divide-line">
              {results.map((value, index) => (
                <li key={`${index}-${value}`} className="flex items-center gap-2 py-1 pr-1.5 pl-3">
                  <span className="w-7 shrink-0 font-mono text-2xs text-ink-faint tabular">
                    {index + 1}
                  </span>
                  <code className="min-w-0 flex-1 text-[13px] break-all text-ink select-all">
                    {value}
                  </code>
                  <CopyButton
                    text={value}
                    label={s.copy}
                    what={s.copyItem(noun, index + 1)}
                    variant="ghost"
                  />
                </li>
              ))}
            </ol>
          ) : (
            <TextArea
              label={s.generated(plural)}
              hideLabel
              bare
              readOnly
              value={joined}
              className="h-96"
            />
          )}
        </Pane>

        {hasResult ? (
          <LazyResultBar
            status="done"
            label={s.resultBar}
            headline={barHeadline}
            text={{
              value: joined,
              filename,
              copyLabel: amount === 1 ? s.copy : s.copyAll,
            }}
            next={runtime?.next}
            // The first values are there on arrival: they have these until
            // the bar's code is fetched.
            fallback={
              <StandingResult headline={barHeadline} name={filename}>
                <DownloadButton
                  filename={filename}
                  content={joined}
                  label={s.save}
                  variant="primary"
                  size="lg"
                />
                <CopyButton
                  text={joined}
                  label={s.copy}
                  what={amount === 1 ? s.copy : s.copyAll}
                  size="lg"
                />
              </StandingResult>
            }
          />
        ) : null}
      </div>

      <p role="status" className="sr-only">
        {results.length > 0 ? s.announce(results.length, noun, plural) : ''}
      </p>
    </ToolLayout>
  );
}
