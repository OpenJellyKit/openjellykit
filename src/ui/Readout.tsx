'use client';

import { Copy, Download } from 'lucide-react';
import { copyText } from '@/lib/clipboard';
import { cx } from '@/lib/cx';
import { downloadBlob } from '@/lib/download';
import type { Readout as ReadoutData, ReadoutSection, ReadoutStat, Tone } from '@/lib/readout';
import { csvBlob, csvFileName, toTsv, type TableData } from '@/lib/table';
import { CopyButton } from './actions';
import { Button } from './Button';
import { Notice } from './feedback';
import { ChangeMark } from './ChangeMark';
import { toast } from './toast';
import { s as actionStrings } from '@/strings/ui/actions';
import { s } from '@/strings/ui/readout';

const VALUE_TONE: Record<Tone, string> = {
  neutral: 'text-ink',
  info: 'text-accent-text',
  ok: 'text-ok',
  warn: 'text-warn',
  danger: 'text-danger',
};

const SEGMENT_TONE = {
  hit: 'bg-mark-hit text-ink rounded-xs',
  add: 'bg-mark-add text-ink rounded-xs',
  remove: 'bg-mark-remove text-ink rounded-xs line-through decoration-ink/40',
} as const;

function SectionTitle({ children }: { children: string }) {
  return <h4 className="label-caps mb-2">{children}</h4>;
}

/**
 * One figure. The value is a button that copies it, so a number can leave the
 * page without being selected by hand.
 */
function Stat({
  stat,
  headline,
  marksChanges,
}: {
  stat: ReadoutStat;
  headline: boolean;
  marksChanges?: boolean;
}) {
  async function copy() {
    if (await copyText(stat.value)) {
      // A long value would fill the toast: it is enough to say it was copied.
      toast(stat.value.length <= 40 ? s.copiedValue(stat.value) : actionStrings.copied, {
        tone: 'ok',
      });
    } else toast(actionStrings.copyBlocked, { tone: 'danger' });
  }
  return (
    <div
      className={cx(
        'relative isolate min-w-0 bg-surface px-3.5 py-3',
        headline && 'max-sm:col-span-2',
      )}
    >
      {marksChanges ? <ChangeMark value={stat.value} /> : null}
      <dt className="truncate pr-5 text-xs text-ink-faint">{stat.label}</dt>
      <dd className="mt-0.5">
        <button
          type="button"
          aria-label={s.copyStat(stat.label, stat.value)}
          title={s.copyThis}
          onClick={copy}
          className={cx(
            'group -mx-1 flex max-w-full items-center rounded-sm px-1 text-left font-mono font-medium break-words text-ink tabular shade hover:bg-sunken max-sm:min-h-11 max-sm:min-w-11 pointer-coarse:min-h-11 pointer-coarse:min-w-11',
            headline ? 'text-2xl' : 'text-lg',
          )}
        >
          <span className="min-w-0">{stat.value}</span>
          {/* In the cell's corner, beside the label: the figure keeps the whole width. */}
          <Copy
            aria-hidden="true"
            className="absolute top-3 right-3 size-3.5 text-ink-faint group-hover:text-ink-soft print:hidden"
          />
        </button>
      </dd>
      {stat.hint ? <dd className="mt-0.5 text-xs text-ink-faint">{stat.hint}</dd> : null}
    </div>
  );
}

/** A table's two ways out: onto the clipboard as cells, and into a CSV file. */
function TableActions({ table, title }: { table: TableData; title?: string }) {
  async function copy() {
    if (await copyText(toTsv(table))) toast(s.tableCopied(table.rows.length), { tone: 'ok' });
    else toast(actionStrings.copyBlocked, { tone: 'danger' });
  }
  function save() {
    try {
      downloadBlob(csvBlob(table), csvFileName(title));
    } catch {
      toast(actionStrings.downloadFailed, { tone: 'danger' });
    }
  }
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-1">
      <Button
        variant="ghost"
        size="sm"
        icon={<Copy aria-hidden="true" />}
        aria-label={title ? s.copyTableNamed(title) : undefined}
        onClick={copy}
      >
        {s.copyTable}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        icon={<Download aria-hidden="true" />}
        aria-label={title ? s.saveCsvNamed(title) : undefined}
        onClick={save}
      >
        {s.saveCsv}
      </Button>
    </div>
  );
}

function Section({ section, marksChanges }: { section: ReadoutSection; marksChanges?: boolean }) {
  switch (section.kind) {
    case 'stats':
      return (
        <div>
          {section.title ? <SectionTitle>{section.title}</SectionTitle> : null}
          <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-line bg-line sm:grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))]">
            {section.stats.map((stat, index) => (
              <Stat
                key={stat.label}
                stat={stat}
                headline={index === 0}
                marksChanges={marksChanges}
              />
            ))}
          </dl>
        </div>
      );

    case 'rows':
      return (
        <div>
          {section.title ? <SectionTitle>{section.title}</SectionTitle> : null}
          <dl className="divide-y divide-line rounded-md border border-line">
            {section.rows.map((row) => (
              <div
                key={row.label}
                className="grid min-h-10 grid-cols-1 items-center gap-x-4 gap-y-0.5 px-3 py-1.5 sm:grid-cols-[minmax(7rem,14rem)_1fr]"
              >
                <dt className="text-[13px] text-ink-soft">{row.label}</dt>
                <dd className="flex min-w-0 items-center justify-between gap-2">
                  <span className="min-w-0">
                    <span
                      className={cx(
                        'block text-sm break-words',
                        row.mono && 'font-mono text-[13px] break-all tabular',
                        VALUE_TONE[row.tone ?? 'neutral'],
                      )}
                    >
                      {row.value}
                    </span>
                    {row.hint ? (
                      <span className="block text-xs text-ink-faint">{row.hint}</span>
                    ) : null}
                  </span>
                  {row.copy ? (
                    <CopyButton
                      text={row.value}
                      label={actionStrings.copy}
                      what={s.copyNamed(row.label)}
                      variant="ghost"
                    />
                  ) : null}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      );

    case 'code':
      return (
        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <h4 className="label-caps">{section.title ?? s.output}</h4>
            <CopyButton
              text={section.text}
              label={actionStrings.copy}
              what={section.title ? s.copyNamed(section.title) : s.copyOutput}
              variant="ghost"
            />
          </div>
          <pre
            tabIndex={0}
            className={cx(
              'max-h-96 scrollbar-slim overflow-auto rounded-md border border-line bg-sunken p-3 font-mono text-[13px] leading-relaxed text-ink print:max-h-none print:overflow-visible print:whitespace-pre-wrap',
              section.wrap ? 'break-words whitespace-pre-wrap' : 'whitespace-pre',
            )}
          >
            {section.text}
          </pre>
        </div>
      );

    case 'table':
      return (
        <div>
          <div className="mb-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <h4 className="label-caps">{section.title ?? s.table}</h4>
            <TableActions table={section} title={section.title} />
          </div>
          <div
            tabIndex={0}
            role="region"
            aria-label={section.title ?? s.table}
            // On paper the whole table is printed: no scroll box, no row cut off.
            className="max-h-[28rem] scrollbar-slim overflow-auto rounded-md border border-line print:max-h-none print:overflow-visible"
          >
            <table className="w-full border-collapse text-left text-[13px]">
              <thead className="sticky top-0 bg-sunken print:static">
                <tr>
                  {section.columns.map((column, index) => (
                    <th
                      key={column}
                      scope="col"
                      className={cx(
                        'border-b border-line px-3 py-2 font-medium whitespace-nowrap text-ink-soft',
                        section.numeric?.includes(index) && 'text-right',
                      )}
                    >
                      {column}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {section.rows.map((row, rowIndex) => (
                  <tr key={rowIndex}>
                    {row.map((cell, index) => (
                      <td
                        key={index}
                        className={cx(
                          'px-3 py-1.5 align-top text-ink',
                          section.numeric?.includes(index)
                            ? 'text-right font-mono whitespace-nowrap tabular'
                            : 'break-words',
                        )}
                      >
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      );

    case 'segments':
      return (
        <div>
          {section.title ? <SectionTitle>{section.title}</SectionTitle> : null}
          <div
            tabIndex={0}
            role="region"
            aria-label={section.title ?? s.highlightedText}
            className={cx(
              'max-h-96 scrollbar-slim overflow-auto rounded-md border border-line bg-sunken p-3 text-sm leading-relaxed break-words whitespace-pre-wrap text-ink',
              section.mono !== false && 'font-mono text-[13px]',
            )}
          >
            {section.segments.map((segment, index) =>
              segment.tone === 'add' ? (
                <ins key={index} className={cx('no-underline', SEGMENT_TONE.add)}>
                  {segment.text}
                </ins>
              ) : segment.tone === 'remove' ? (
                <del key={index} className={SEGMENT_TONE.remove}>
                  {segment.text}
                </del>
              ) : segment.tone === 'hit' ? (
                <mark key={index} className={SEGMENT_TONE.hit}>
                  {segment.text}
                </mark>
              ) : (
                <span key={index}>{segment.text}</span>
              ),
            )}
          </div>
        </div>
      );

    case 'note':
      return <Notice tone={section.tone}>{section.text}</Notice>;
  }
}

/**
 * Renders a structured result. The summary line is a live region, so screen
 * readers hear the verdict when it changes while the Readout stays on screen.
 * A live region that enters the page already filled is often not read, so a
 * layout that swaps the Readout in for an empty or error state shows the
 * summary with `ReadoutStatus` instead, kept mounted throughout, and passes
 * the Readout its data without the summary (the shells do this).
 *
 * With `marksChanges`, a figure in a `stats` section is marked for a moment
 * when it changes: for results that are recalculated while someone watches,
 * as in a calculator. The figure itself changes at once.
 */
export function Readout({
  data,
  className,
  marksChanges,
}: {
  data: ReadoutData;
  className?: string;
  marksChanges?: boolean;
}) {
  return (
    <div className={cx('flex flex-col gap-5', className)}>
      {data.summary ? (
        <Notice tone={data.summary.tone} role="status">
          {data.summary.text}
        </Notice>
      ) : null}
      {data.sections.map((section, index) => (
        <Section key={index} section={section} marksChanges={marksChanges} />
      ))}
    </div>
  );
}
