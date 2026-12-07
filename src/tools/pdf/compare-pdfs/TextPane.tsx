'use client';

import { useMemo } from 'react';
import type { DiffRow, Segment } from '@/engines/line-diff';
import { cx } from '@/lib/cx';
import {
  CopyButton,
  DownloadButton,
  ErrorNotice,
  Notice,
  Pane,
  ProgressBar,
  Segmented,
  Toggle,
} from '@/ui';
import type { OpenedPdf } from '@/ui/pdf-stage';
import {
  buildReport,
  capRows,
  dividerText,
  documentRows,
  pageRows,
  reportName,
  textTotals,
  type PageVerdict,
  type TextComparison,
  type ViewRow,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

type SetOption = <K extends keyof Options>(key: K, value: Options[K]) => void;

const CELL = 'flex min-w-0 items-start gap-1.5 px-2 py-0.5';
const NUMBER =
  'w-7 shrink-0 select-none text-right font-mono text-2xs leading-6 text-ink-faint tabular';
const SIGN = 'w-3 shrink-0 select-none text-center font-mono text-sm leading-6 font-semibold';
const WORDS =
  'min-w-0 flex-1 text-sm leading-6 break-words whitespace-pre-wrap text-ink [overflow-wrap:anywhere]';

type Tone = 'same' | 'remove' | 'add';

function Parts({ parts, tone }: { parts: readonly Segment[]; tone: 'remove' | 'add' }) {
  return parts.map((part, index) =>
    !part.changed ? (
      <span key={index}>{part.text}</span>
    ) : tone === 'add' ? (
      <ins key={index} className="rounded-xs bg-mark-add no-underline">
        {part.text}
      </ins>
    ) : (
      <del key={index} className="rounded-xs bg-mark-remove">
        {part.text}
      </del>
    ),
  );
}

/** One line of one side: its number, a sign that says what happened to it, and its words. */
function Line({
  number,
  tone,
  label,
  className,
  children,
}: {
  number: number;
  tone: Tone;
  /** Said before the line by a screen reader, where the sign and the colour say it to the eye. */
  label?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      data-line={tone}
      className={cx(
        CELL,
        tone === 'remove' && 'bg-danger-soft',
        tone === 'add' && 'bg-ok-soft',
        className,
      )}
    >
      <span className={NUMBER}>{number}</span>
      <span aria-hidden="true" className={cx(SIGN, tone === 'same' && 'invisible')}>
        {tone === 'remove' ? '−' : '+'}
      </span>
      <span className={WORDS}>
        {label ? <span className="sr-only">{label}</span> : null}
        {children}
      </span>
    </div>
  );
}

/** The space beside a line the other PDF has no line for. Only drawn where the sides sit apart. */
function Gap() {
  return <div aria-hidden="true" className="bg-sunken/60 max-md:hidden" />;
}

/**
 * One row of the comparison. Side by side, the original sits left and the revised right from
 * tablet width; on a phone the two stack, and an unchanged line is shown once: the same as the
 * inline layout, so nothing is ever squeezed into half a narrow screen.
 */
function Row({ row, side }: { row: DiffRow; side: boolean }) {
  const frame = cx('grid', side && 'md:grid-cols-2 md:divide-x md:divide-line');
  switch (row.kind) {
    case 'same':
      return (
        <div className={frame}>
          {side ? (
            <Line number={row.left} tone="same" className="max-md:hidden">
              {row.leftText}
            </Line>
          ) : null}
          <Line number={row.right} tone="same">
            {row.rightText}
          </Line>
        </div>
      );
    case 'change':
      return (
        <div className={frame}>
          <Line number={row.left} tone="remove" label={s.changedFromLabel}>
            <Parts parts={row.before} tone="remove" />
          </Line>
          <Line number={row.right} tone="add" label={s.changedToLabel}>
            <Parts parts={row.after} tone="add" />
          </Line>
        </div>
      );
    case 'remove':
      return (
        <div className={frame}>
          <Line number={row.left} tone="remove" label={s.removedLabel}>
            <del className="no-underline">{row.text}</del>
          </Line>
          {side ? <Gap /> : null}
        </div>
      );
    case 'add':
      return (
        <div className={frame}>
          {side ? <Gap /> : null}
          <Line number={row.right} tone="add" label={s.addedLabel}>
            <ins className="no-underline">{row.text}</ins>
          </Line>
        </div>
      );
  }
}

function Rows({ rows, side }: { rows: readonly ViewRow[]; side: boolean }) {
  return (
    <div
      role="group"
      aria-label={s.diffLabel}
      data-diff-rows=""
      className="divide-y divide-line/60 rounded-md border border-line"
    >
      {rows.map((row, index) =>
        row.kind === 'page' ? (
          <h4
            key={index}
            data-page-divider=""
            className="label-caps bg-sunken px-3 py-1.5 first:rounded-t-md"
          >
            {dividerText(row)}
          </h4>
        ) : row.kind === 'skip' ? (
          <p key={index} className="bg-sunken/50 px-3 py-1 text-center text-xs text-ink-faint">
            {s.hiddenLines(row.count)}
          </p>
        ) : (
          <Row key={index} row={row} side={side} />
        ),
      )}
    </div>
  );
}

export function TextPane({
  a,
  b,
  page,
  values,
  set,
  text,
  error,
  verdicts,
}: {
  a: OpenedPdf;
  b: OpenedPdf;
  page: number;
  values: Options;
  set: SetOption;
  text: TextComparison | null;
  error: unknown;
  verdicts: readonly PageVerdict[];
}) {
  const all = values.scope === 'all';
  const { rows, total } = useMemo(
    () =>
      capRows(
        !text
          ? []
          : all
            ? documentRows(text, values.changesOnly)
            : pageRows(text, page, values.changesOnly),
      ),
    [text, all, page, values.changesOnly],
  );
  const totals = useMemo(() => (text ? textTotals(text) : null), [text]);
  const count = all ? totals : (text?.pages[page - 1] ?? null);
  const identical = count !== null && count.added + count.removed + count.changed === 0;
  const ignoring = values.ignoreCase || values.ignoreWhitespace;
  const sum = (lines: readonly number[]) => lines.reduce((whole, part) => whole + part, 0);
  const noText = text !== null && sum(text.linesA) + sum(text.linesB) === 0;
  const blankPage =
    text !== null && !all && (text.linesA[page - 1] ?? 0) + (text.linesB[page - 1] ?? 0) === 0;

  const report = (format: 'md' | 'txt') =>
    buildReport(
      {
        format,
        nameA: a.file.name,
        nameB: b.file.name,
        verdicts,
        totals,
        sensitivity: values.sensitivity,
        options: { ignoreCase: values.ignoreCase, ignoreWhitespace: values.ignoreWhitespace },
        scope: all ? 'all' : page,
        rows,
        totalRows: total,
      },
      text?.pages ?? null,
    );

  return (
    <Pane title={all ? s.textTitleAll : s.textTitlePage(page)}>
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
          <Segmented
            label={fields.scope.label}
            value={values.scope}
            options={fields.scope.options}
            onChange={(scope) => set('scope', scope)}
          />
          <Segmented
            label={fields.layout.label}
            value={values.layout}
            options={fields.layout.options}
            onChange={(layout) => set('layout', layout)}
          />
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
          <Toggle
            label={fields.ignoreCase.label}
            checked={values.ignoreCase}
            onChange={(on) => set('ignoreCase', on)}
          />
          <Toggle
            label={fields.ignoreWhitespace.label}
            checked={values.ignoreWhitespace}
            onChange={(on) => set('ignoreWhitespace', on)}
          />
          <Toggle
            label={fields.changesOnly.label}
            checked={values.changesOnly}
            onChange={(on) => set('changesOnly', on)}
          />
        </div>

        {error ? (
          <ErrorNotice error={error} />
        ) : !text || !count ? (
          <div role="status">
            <ProgressBar label={s.comparingText} />
          </div>
        ) : (
          <>
            <div role="status">
              <Notice tone={noText || blankPage ? 'info' : identical ? 'ok' : 'warn'}>
                {noText
                  ? s.noTextEither
                  : blankPage
                    ? s.noTextPage
                    : identical
                      ? all
                        ? ignoring
                          ? s.textIdenticalAllIgnoring
                          : s.textIdenticalAll
                        : ignoring
                          ? s.textIdenticalPageIgnoring
                          : s.textIdenticalPage
                      : s.textSummary(count.added, count.removed, count.changed)}
              </Notice>
            </div>
            {all && !text.document && !identical ? <Notice>{s.pagedFallback}</Notice> : null}
            {rows.length > 0 ? <Rows rows={rows} side={values.layout === 'side'} /> : null}
            {total > rows.length ? (
              <Notice tone="warn">{s.truncated(rows.length, total)}</Notice>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <CopyButton label={s.copyReport} text={() => report('md')} />
              <DownloadButton
                label={s.downloadMd}
                filename={reportName(a.file.name, b.file.name, 'md')}
                type="text/markdown"
                content={() => report('md')}
              />
              <DownloadButton
                label={s.downloadTxt}
                filename={reportName(a.file.name, b.file.name, 'txt')}
                content={() => report('txt')}
              />
            </div>
          </>
        )}
      </div>
    </Pane>
  );
}
