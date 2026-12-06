'use client';

import { ChevronLeft, ChevronRight, Plus, Trash2, X } from 'lucide-react';
import { useMemo, useRef, useState, type ComponentProps } from 'react';
import { flushSync } from 'react-dom';
import { parseNumberText } from '@/lib/number-text';
import { Badge, Button, DownloadButton, IconButton, Notice, NumberInput, Pane } from '@/ui';
import {
  addColumn,
  cellsOf,
  joinRows,
  moveColumn,
  MAX_COLUMNS,
  MIN_CELL,
  PREVIEW_ROWS,
  removeColumn,
  roundPoints,
  setEdge,
  splitRow,
  tableFileName,
  toCsv,
  type Edge,
  type PageResult,
  type Table,
} from './logic';
import type { TableState } from './run';
import { s } from './strings';

const EDGES: readonly { edge: Edge; label: string }[] = [
  { edge: 'left', label: s.edgeLeft },
  { edge: 'right', label: s.edgeRight },
  { edge: 'top', label: s.edgeTop },
  { edge: 'bottom', label: s.edgeBottom },
];

type PositionProps = Omit<
  ComponentProps<typeof NumberInput>,
  'onChange' | 'min' | 'max' | 'error'
> & {
  /** The positions it may take without crossing a guide or leaving the page. */
  min: number;
  max: number;
  /** Said when a position outside min..max is typed: nothing is changed. */
  outside: string;
  onCommit: (value: number) => void;
};

/**
 * A position typed digit by digit passes through values that would reorder
 * the guides or push them out of the table ("4" on the way to "450"), so what
 * is typed is applied on Enter or on leaving the field, and only if the field
 * then holds a number in range; Escape puts back the value in use. A step
 * with the arrow keys is applied at once, kept in range.
 */
function PositionInput({ value, min, max, outside, onCommit, className, ...rest }: PositionProps) {
  const [typed, setTyped] = useState<number | null>(null);
  const [refused, setRefused] = useState(false);
  const stepping = useRef(false);
  const settle = (text: string) => {
    const parsed = parseNumberText(text);
    const pending = typed;
    setTyped(null);
    // Empty or not a number: the field goes back to the value in use.
    if (pending === null || parsed.kind !== 'number') return;
    if (parsed.value < min || parsed.value > max) {
      setRefused(true);
      return;
    }
    onCommit(parsed.value);
  };
  return (
    <div
      className={className}
      onKeyDownCapture={(event) => {
        stepping.current = event.key === 'ArrowUp' || event.key === 'ArrowDown';
        if (event.key === 'Enter') settle((event.target as HTMLInputElement).value);
        if (event.key === 'Escape') {
          setTyped(null);
          setRefused(false);
        }
      }}
      onBlur={(event) => settle((event.target as HTMLInputElement).value)}
    >
      <NumberInput
        {...rest}
        min={min}
        max={max}
        error={refused ? outside : undefined}
        value={typed ?? value}
        onChange={(next) => {
          setRefused(false);
          if (stepping.current) {
            stepping.current = false;
            setTyped(null);
            onCommit(next);
          } else {
            setTyped(next);
          }
        }}
      />
    </div>
  );
}

/**
 * One table: a preview of its cells as they will be saved, with buttons to
 * join or split rows, and its edges and column guides as numbers that can be
 * typed, stepped with the arrow keys or nudged with buttons. Every change
 * redraws the preview and the outline on the page.
 */
export function TableCard({
  page,
  index,
  state,
  base,
  rowsFor,
  onChange,
  onRemove,
}: {
  page: PageResult;
  index: number;
  state: TableState;
  base: string;
  rowsFor: (cells: string[][]) => string[][];
  onChange: (table: Table) => void;
  onRemove: () => void;
}) {
  const { table } = state;
  const { grid } = table;
  const { cells, rowLines } = useMemo(() => cellsOf(page.lines, grid), [page.lines, grid]);
  const setGrid = (next: Table['grid']) => onChange({ ...table, grid: next });
  // A removed guide takes its buttons with it; focus goes on to the add button.
  const addGuideRef = useRef<HTMLButtonElement>(null);
  // Typed positions are kept from crossing a guide; tenths, as the fields show them.
  const up = (v: number) => Math.ceil(v * 10) / 10;
  const down = (v: number) => Math.floor(v * 10) / 10;
  const edgeRange = (edge: Edge): [number, number] => {
    const first = grid.columns[0] ?? grid.right;
    const last = grid.columns[grid.columns.length - 1] ?? grid.left;
    if (edge === 'left') return [0, down(first - MIN_CELL)];
    if (edge === 'right') return [up(last + MIN_CELL), down(page.width)];
    if (edge === 'top') return [0, down(grid.bottom - MIN_CELL)];
    return [up(grid.top + MIN_CELL), down(page.height)];
  };
  const guideRange = (column: number): [number, number] => [
    up((grid.columns[column - 1] ?? grid.left) + MIN_CELL),
    down((grid.columns[column + 1] ?? grid.right) - MIN_CELL),
  ];
  const columns = grid.columns.length + 1;
  const shown = cells.slice(0, PREVIEW_ROWS);
  const header = table.header && cells.length > 1;
  let origin = s.aligned;
  if (state.manual) origin = s.byHand;
  else if (table.ruled) origin = s.ruled;

  return (
    <Pane
      title={s.tableTitle(index, columns, cells.length)}
      actions={
        <>
          <DownloadButton
            filename={tableFileName(base, page.number, index, 'csv')}
            content={() => toCsv(rowsFor(cells))}
            type="text/csv;charset=utf-8"
          />
          <IconButton
            label={s.removeTable}
            icon={<Trash2 aria-hidden="true" />}
            variant="ghost"
            size="sm"
            onClick={onRemove}
          />
        </>
      }
      footer={cells.length > PREVIEW_ROWS ? s.previewLimit(PREVIEW_ROWS, cells.length) : null}
      flush
    >
      <div className="flex flex-wrap gap-2 px-3 pt-3">
        <Badge>{origin}</Badge>
        {header ? <Badge>{s.headerRow}</Badge> : null}
      </div>
      {table.columnsFound ? (
        <Notice tone="warn" className="mx-3 mt-3">
          {s.cutNote(index, table.columnsFound, MAX_COLUMNS + 1)}
        </Notice>
      ) : null}
      {/* What a change to the grid did, for someone who cannot see the preview redraw. */}
      <p role="status" className="sr-only">
        {s.gridStatus(index, columns, cells.length, grid.columns.map(roundPoints))}
      </p>
      <div
        className="m-3 max-h-[28rem] scrollbar-slim overflow-auto rounded-md border border-line"
        tabIndex={0}
        role="region"
        aria-label={s.tableCaption(page.number, index)}
      >
        <table className="w-full text-sm">
          <caption className="sr-only">{s.tableCaption(page.number, index)}</caption>
          <thead className="sticky top-0 bg-sunken text-left text-xs text-ink-soft">
            <tr>
              <th scope="col" className="px-2 py-1.5 font-medium">
                {s.rowNumber}
              </th>
              {Array.from({ length: columns }, (_, column) => (
                <th key={column} scope="col" className="px-2 py-1.5 font-medium whitespace-nowrap">
                  {s.column(column + 1)}
                </th>
              ))}
              <th scope="col" className="px-2 py-1.5 font-medium">
                <span className="sr-only">{s.rowActions}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map((row, r) => {
              const isHeader = header && r === 0;
              return (
                <tr
                  key={r}
                  className={
                    isHeader ? 'border-t border-line bg-accent-soft' : 'border-t border-line'
                  }
                >
                  <th
                    scope="row"
                    className="px-2 py-1 text-left align-top font-normal text-ink-soft tabular-nums"
                  >
                    {r + 1}
                  </th>
                  {row.map((cell, column) => (
                    <td
                      key={column}
                      className={`max-w-64 px-2 py-1 align-top break-words whitespace-pre-line ${isHeader ? 'font-semibold' : ''}`}
                    >
                      {cell === '' ? <span className="sr-only">{s.emptyCell}</span> : cell}
                    </td>
                  ))}
                  <td className="px-1 py-0.5 text-right align-top whitespace-nowrap">
                    {r < cells.length - 1 ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={s.joinRow(r + 1)}
                        onClick={() => setGrid(joinRows(grid, r))}
                      >
                        {s.join}
                      </Button>
                    ) : null}
                    {(rowLines[r]?.length ?? 0) > 1 ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label={s.splitRow(r + 1)}
                        onClick={() => setGrid(splitRow(grid, rowLines[r] ?? []))}
                      >
                        {s.split}
                      </Button>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <details className="border-t border-line px-3 py-2">
        <summary className="cursor-pointer py-1 text-sm font-medium text-ink">
          {s.gridTitle}
        </summary>
        <div className="flex flex-col gap-3 pt-2 pb-1">
          <p className="text-sm text-ink-soft">{s.gridHelp}</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {EDGES.map(({ edge, label }) => {
              const [low, high] = edgeRange(edge);
              return (
                <PositionInput
                  key={edge}
                  label={label}
                  unit={s.points}
                  step={1}
                  min={low}
                  max={high}
                  outside={
                    edge === 'left' || edge === 'right'
                      ? s.edgeOutside(low, high)
                      : s.positionOutside(low, high)
                  }
                  value={roundPoints(grid[edge])}
                  onCommit={(value) => setGrid(setEdge(grid, edge, value, page))}
                />
              );
            })}
          </div>
          {grid.columns.length === 0 ? <p className="text-sm text-ink-soft">{s.noGuides}</p> : null}
          <ol className="flex flex-col gap-2">
            {grid.columns.map((x, column) => {
              const [low, high] = guideRange(column);
              return (
                <li key={column} className="flex flex-wrap items-end gap-1">
                  <PositionInput
                    label={s.guide(column + 1)}
                    unit={s.points}
                    step={1}
                    min={low}
                    max={high}
                    outside={s.guideOutside(column + 1, low, high)}
                    value={roundPoints(x)}
                    onCommit={(value) => setGrid(moveColumn(grid, column, value))}
                    className="w-40"
                  />
                  <IconButton
                    label={s.nudgeLeft(column + 1)}
                    icon={<ChevronLeft aria-hidden="true" />}
                    onClick={() => setGrid(moveColumn(grid, column, Math.max(low, x - 1)))}
                  />
                  <IconButton
                    label={s.nudgeRight(column + 1)}
                    icon={<ChevronRight aria-hidden="true" />}
                    onClick={() => setGrid(moveColumn(grid, column, Math.min(high, x + 1)))}
                  />
                  <IconButton
                    label={s.removeGuide(column + 1)}
                    icon={<X aria-hidden="true" />}
                    onClick={() => {
                      // Drawn first, so that the add button is enabled if the table was at the limit.
                      flushSync(() => setGrid(removeColumn(grid, column)));
                      addGuideRef.current?.focus();
                    }}
                  />
                </li>
              );
            })}
          </ol>
          <Button
            ref={addGuideRef}
            size="sm"
            className="self-start"
            icon={<Plus aria-hidden="true" />}
            disabled={grid.columns.length >= MAX_COLUMNS}
            onClick={() => setGrid(addColumn(grid))}
          >
            {s.addGuide}
          </Button>
          {grid.columns.length >= MAX_COLUMNS ? (
            <p className="text-sm text-ink-soft">{s.guideLimit(MAX_COLUMNS + 1)}</p>
          ) : null}
        </div>
      </details>
    </Pane>
  );
}
