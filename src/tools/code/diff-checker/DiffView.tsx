'use client';

import type { Segment } from '@/engines/line-diff';
import type { ViewRow } from './logic';
import { s } from './strings';

const TEXT = 'whitespace-pre-wrap break-all px-2 py-0.5 align-top';
const NUMBER =
  'w-12 select-none px-1.5 py-0.5 text-right align-top tabular-nums text-ink-faint border-r border-line';

function Segments({ parts, tone }: { parts: Segment[]; tone: 'add' | 'remove' }) {
  return parts.map((part, index) =>
    !part.changed ? (
      <span key={index}>{part.text}</span>
    ) : tone === 'add' ? (
      <ins key={index} className="rounded-xs bg-mark-add text-ink no-underline">
        {part.text}
      </ins>
    ) : (
      <del key={index} className="rounded-xs bg-mark-remove text-ink">
        {part.text}
      </del>
    ),
  );
}

function Marker({ symbol, label }: { symbol: string; label: string }) {
  return (
    <>
      <span aria-hidden="true" className="mr-1 font-semibold">
        {symbol}
      </span>
      <span className="sr-only">{label}</span>
    </>
  );
}

function Skip({ count, span }: { count: number; span: number }) {
  return (
    <tr className="bg-sunken">
      <td colSpan={span} className="px-2 py-1 text-center font-sans text-xs text-ink-faint">
        {s.hiddenLines(count)}
      </td>
    </tr>
  );
}

function SplitRow({ row }: { row: Exclude<ViewRow, { kind: 'skip' }> }) {
  switch (row.kind) {
    case 'same':
      return (
        <tr>
          <td className={NUMBER}>{row.left}</td>
          <td className={TEXT}>{row.leftText}</td>
          <td className={NUMBER}>{row.right}</td>
          <td className={TEXT}>{row.rightText}</td>
        </tr>
      );
    case 'change':
      return (
        <tr>
          <td className={`${NUMBER} bg-danger-soft`}>{row.left}</td>
          <td className={`${TEXT} bg-danger-soft`}>
            <Marker symbol="−" label={s.changedLabel} />
            <Segments parts={row.before} tone="remove" />
          </td>
          <td className={`${NUMBER} bg-ok-soft`}>{row.right}</td>
          <td className={`${TEXT} bg-ok-soft`}>
            <Marker symbol="+" label={s.changedLabel} />
            <Segments parts={row.after} tone="add" />
          </td>
        </tr>
      );
    case 'remove':
      return (
        <tr>
          <td className={`${NUMBER} bg-danger-soft`}>{row.left}</td>
          <td className={`${TEXT} bg-danger-soft`}>
            <Marker symbol="−" label={s.removedLabel} />
            <del className="no-underline">{row.text}</del>
          </td>
          <td className={`${NUMBER} bg-sunken`} />
          <td className={`${TEXT} bg-sunken`} />
        </tr>
      );
    case 'add':
      return (
        <tr>
          <td className={`${NUMBER} bg-sunken`} />
          <td className={`${TEXT} bg-sunken`} />
          <td className={`${NUMBER} bg-ok-soft`}>{row.right}</td>
          <td className={`${TEXT} bg-ok-soft`}>
            <Marker symbol="+" label={s.addedLabel} />
            <ins className="no-underline">{row.text}</ins>
          </td>
        </tr>
      );
  }
}

function InlineRows({ row }: { row: Exclude<ViewRow, { kind: 'skip' }> }) {
  switch (row.kind) {
    case 'same':
      return (
        <tr>
          <td className={NUMBER}>{row.left}</td>
          <td className={NUMBER}>{row.right}</td>
          <td className={TEXT}>{row.rightText}</td>
        </tr>
      );
    case 'change':
      return (
        <>
          <tr className="bg-danger-soft">
            <td className={NUMBER}>{row.left}</td>
            <td className={NUMBER} />
            <td className={TEXT}>
              <Marker symbol="−" label={s.removedLabel} />
              <Segments parts={row.before} tone="remove" />
            </td>
          </tr>
          <tr className="bg-ok-soft">
            <td className={NUMBER} />
            <td className={NUMBER}>{row.right}</td>
            <td className={TEXT}>
              <Marker symbol="+" label={s.addedLabel} />
              <Segments parts={row.after} tone="add" />
            </td>
          </tr>
        </>
      );
    case 'remove':
      return (
        <tr className="bg-danger-soft">
          <td className={NUMBER}>{row.left}</td>
          <td className={NUMBER} />
          <td className={TEXT}>
            <Marker symbol="−" label={s.removedLabel} />
            <del className="no-underline">{row.text}</del>
          </td>
        </tr>
      );
    case 'add':
      return (
        <tr className="bg-ok-soft">
          <td className={NUMBER} />
          <td className={NUMBER}>{row.right}</td>
          <td className={TEXT}>
            <Marker symbol="+" label={s.addedLabel} />
            <ins className="no-underline">{row.text}</ins>
          </td>
        </tr>
      );
  }
}

/** The comparison as a table: four columns side by side, or three inline. */
export function DiffView({ rows, view }: { rows: ViewRow[]; view: 'split' | 'inline' }) {
  const split = view === 'split';
  return (
    <div className="overflow-x-auto rounded-md border border-line">
      <table className="w-full table-fixed border-collapse font-mono text-sm leading-relaxed">
        <caption className="sr-only">{s.tableCaption}</caption>
        <colgroup>
          {split ? (
            <>
              <col className="w-12" />
              <col />
              <col className="w-12" />
              <col />
            </>
          ) : (
            <>
              <col className="w-12" />
              <col className="w-12" />
              <col />
            </>
          )}
        </colgroup>
        <thead className="sr-only">
          <tr>
            {split ? (
              <>
                <th scope="col">{s.originalLine}</th>
                <th scope="col">{s.original}</th>
                <th scope="col">{s.changedLine}</th>
                <th scope="col">{s.changed}</th>
              </>
            ) : (
              <>
                <th scope="col">{s.originalLine}</th>
                <th scope="col">{s.changedLine}</th>
                <th scope="col">{s.text}</th>
              </>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) =>
            row.kind === 'skip' ? (
              <Skip key={index} count={row.count} span={split ? 4 : 3} />
            ) : split ? (
              <SplitRow key={index} row={row} />
            ) : (
              <InlineRows key={index} row={row} />
            ),
          )}
        </tbody>
      </table>
    </div>
  );
}
