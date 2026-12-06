'use client';

import { Link2, RotateCcw } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import { copyText } from '@/lib/clipboard';
import type { Fields, FieldValues } from '@/lib/fields';
import { currentShareUrl } from '@/lib/hash-state';
import type { Readout as ReadoutData } from '@/lib/readout';
import { calculationSummary, inputLines } from '@/lib/summary';
import { s } from '@/strings/shells/calculator';
import {
  Button,
  CopyButton,
  ErrorNotice,
  FieldsForm,
  IconButton,
  LazyResultBar,
  StandingResult,
  Pane,
  preloadResultBar,
  PrintFooter,
  PrintInputs,
  printPage,
  Readout,
  ReadoutStatus,
  toast,
  ToolLayout,
  useFieldValues,
  useToolRuntime,
} from '@/ui';
import type { FieldState } from '@/ui';

export type CalculatorShellProps<F extends Fields> = {
  /** The form, as a module-level constant. */
  fields: F;
  /**
   * Pure function from the form values to a structured result. Throw a
   * `ToolError` when the inputs cannot produce an answer.
   */
  compute: (values: FieldValues<F>) => ReadoutData;
  /**
   * Values the form starts from instead of the fields' defaults. On a preset
   * route the preset's values are applied on top of these, and whatever the
   * address holds on top of that.
   */
  initialValues?: Partial<FieldValues<F>>;
  /** Title of the form pane. Default "Inputs". */
  formTitle?: string;
  /** Title of the results pane. Default "Result". */
  resultTitle?: string;
  /**
   * `hash` (default) keeps the inputs in the URL so a calculation can be
   * shared or bookmarked. Use `none` for inputs that should not end up in a
   * link, such as anything secret.
   */
  persist?: 'hash' | 'none';
  /** `side` puts form and result next to each other on desktop; `stack` is one column. */
  layout?: 'side' | 'stack';
  /** Extra content under the form: presets, quick-fill buttons. */
  formExtra?: (state: FieldState<F>) => ReactNode;
  /** Extra content under the result: a chart, an explanation. */
  resultExtra?: (values: FieldValues<F>, result: ReadoutData) => ReactNode;
  /**
   * What the result bar says was worked out, when the tool can say it better
   * than its first figure: "353.37 a month for 25 years". Default: the first
   * figure with its label.
   */
  headline?: (values: FieldValues<F>, result: ReadoutData) => string;
};

/** The figure a screen reader should hear when the result changes. */
function headline(result: ReadoutData): string {
  for (const section of result.sections) {
    if (section.kind === 'stats' && section.stats[0]) {
      return s.headline(section.stats[0].label, section.stats[0].value);
    }
    if (section.kind === 'rows' && section.rows[0]) {
      return s.headline(section.rows[0].label, section.rows[0].value);
    }
  }
  return s.updated;
}

/** What the result bar says: the first figure, or that there is a result. */
function barHeadline(result: ReadoutData): string {
  const first = headline(result);
  return first === s.updated ? s.workedOut : first;
}

/**
 * Shell for calculators and converters: a typed form on one side, results on
 * the other, recalculated on every change. Inputs live in the URL hash, so the
 * address bar is always a link to the current calculation.
 *
 * Under the figures is the result bar: "Copy summary" (the inputs, the
 * figures and the link, as plain text), Share where the browser has a share
 * sheet, and Print, which prints the inputs and the result without the page
 * around them.
 */
export function CalculatorShell<F extends Fields>({
  fields,
  compute,
  initialValues,
  formTitle = s.formTitle,
  resultTitle = s.resultTitle,
  persist = 'hash',
  layout = 'side',
  formExtra,
  resultExtra,
  headline: toolHeadline,
}: CalculatorShellProps<F>) {
  const state = useFieldValues(fields, { persist, initialValues });
  const { values, set, reset, pristine } = state;
  const runtime = useToolRuntime();

  const outcome = useMemo(() => {
    try {
      return { ok: true as const, value: compute(values) };
    } catch (error) {
      return { ok: false as const, error };
    }
  }, [compute, values]);

  const inputs = useMemo(() => inputLines(fields, values), [fields, values]);

  /** The calculation as plain text. Read when it is asked for, so the link is the current one. */
  function summary(): string {
    if (!outcome.ok) return '';
    return calculationSummary({
      title: runtime?.title,
      inputs,
      readout: outcome.value,
      link: persist === 'hash' ? currentShareUrl() : undefined,
    });
  }

  const shownHeadline = !outcome.ok
    ? ''
    : toolHeadline
      ? toolHeadline(values, outcome.value)
      : barHeadline(outcome.value);

  async function share() {
    // Make sure the address reflects the very latest values before copying.
    await new Promise((resolve) => setTimeout(resolve, 250));
    if (await copyText(currentShareUrl())) toast(s.linkCopied, { tone: 'ok' });
    else toast(s.linkNotCopied, { tone: 'danger' });
  }

  return (
    <ToolLayout
      className={
        layout === 'side'
          ? 'lg:grid lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)] lg:items-start print:flex'
          : undefined
      }
    >
      <Pane
        title={formTitle}
        // Paper gets the inputs as a short list instead of a form.
        className="print:hidden"
        actions={
          <IconButton
            label={s.reset}
            caption={s.resetWord}
            icon={<RotateCcw aria-hidden="true" />}
            disabled={pristine}
            onClick={reset}
          />
        }
      >
        <FieldsForm
          fields={fields}
          values={values}
          onChange={(key, value) => {
            // Somebody is using the form: the bar under the result is fetched now.
            preloadResultBar();
            set(key, value);
          }}
          layout={layout === 'side' ? 'stack' : 'grid'}
        />
        {formExtra ? <div className="mt-4">{formExtra(state)}</div> : null}
      </Pane>

      <div className="flex min-w-0 flex-col gap-4">
        <PrintInputs inputs={inputs} />
        <Pane
          title={resultTitle}
          actions={
            persist === 'hash' ? (
              <Button variant="ghost" size="sm" icon={<Link2 aria-hidden="true" />} onClick={share}>
                {s.copyLink}
              </Button>
            ) : undefined
          }
        >
          {/* Mounted whatever the outcome, so the first result after an error is heard too. */}
          <ReadoutStatus
            summary={outcome.ok ? outcome.value.summary : undefined}
            fallback={outcome.ok ? headline(outcome.value) : undefined}
          />
          {outcome.ok ? (
            <>
              <Readout data={{ ...outcome.value, summary: undefined }} marksChanges />
              {resultExtra ? (
                <div className="mt-5">{resultExtra(values, outcome.value)}</div>
              ) : null}
            </>
          ) : (
            <ErrorNotice error={outcome.error} />
          )}
        </Pane>

        {outcome.ok ? (
          <LazyResultBar
            status="done"
            label={s.resultBar}
            headline={shownHeadline}
            readout={{ summary }}
            onPrint={printPage}
            next={runtime?.next}
            className="print:hidden"
            // The figures are there on arrival: they have this until the
            // bar's code is fetched.
            fallback={
              <StandingResult headline={shownHeadline}>
                <CopyButton text={summary} label={s.copySummary} variant="primary" size="lg" />
              </StandingResult>
            }
          />
        ) : null}
        <PrintFooter link={persist === 'hash'} />
      </div>
    </ToolLayout>
  );
}
