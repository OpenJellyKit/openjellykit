'use client';

import { RotateCcw } from 'lucide-react';
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { code } from '@/lib/strings';
import {
  Button,
  CopyButton,
  ErrorNotice,
  FieldsForm,
  IconButton,
  Notice,
  Pane,
  Segmented,
  TextInput,
  ToolLayout,
  useFieldValues,
} from '@/ui';
import {
  areaHue,
  areaText,
  buildCss,
  buildHtml,
  emptyCells,
  fitAreaText,
  paintCells,
  readGrid,
  type Grid,
} from './logic';
import { fields } from './options';
import { s } from './strings';

type Cell = { row: number; column: number };
type Brush = 'paint' | 'erase';
type ActiveDrag = { pointer: number; from: Cell; to: Cell };

const BRUSHES = [
  { value: 'paint' as const, label: s.paint },
  { value: 'erase' as const, label: s.erase },
];

function within(cell: Cell, from: Cell, to: Cell): boolean {
  return (
    cell.row >= Math.min(from.row, to.row) &&
    cell.row <= Math.max(from.row, to.row) &&
    cell.column >= Math.min(from.column, to.column) &&
    cell.column <= Math.max(from.column, to.column)
  );
}

function cellFromElement(element: Element | null): Cell | null {
  const button = element?.closest<HTMLElement>('[data-cell]');
  if (!button) return null;
  const row = Number(button.dataset.row);
  const column = Number(button.dataset.col);
  if (!Number.isInteger(row) || !Number.isInteger(column)) return null;
  return { row, column };
}

function fill(hue: number) {
  return { background: `hsl(${hue} 70% 86%)`, color: '#14181f' };
}

function CodePane({ title, text }: { title: string; text: string }) {
  return (
    <Pane title={title} flush actions={<CopyButton text={text} label={s.copy} variant="ghost" />}>
      <pre
        tabIndex={0}
        className="max-h-80 scrollbar-slim overflow-auto p-3 font-mono text-[13px] leading-relaxed break-words whitespace-pre-wrap text-ink"
      >
        {text}
      </pre>
    </Pane>
  );
}

function Preview({ grid, columnGap, rowGap }: { grid: Grid; columnGap: number; rowGap: number }) {
  const hues = new Map(grid.areas.map((area, index) => [area.name, areaHue(index)]));
  return (
    // The grid itself is the tool's output, so its template is an inline style.
    <div
      role="img"
      aria-label={s.previewAlt(grid.columnCount, grid.rowCount, grid.areas.length)}
      className="h-80 w-full overflow-hidden rounded-md border border-line bg-surface p-2"
      style={{
        display: 'grid',
        gridTemplateColumns: grid.columns,
        gridTemplateRows: grid.rows,
        gridTemplateAreas:
          grid.areas.length > 0
            ? areaText(grid.cells)
                .split('\n')
                .map((row) => code`"${row}"`)
                .join(' ')
            : undefined,
        columnGap,
        rowGap,
      }}
    >
      {grid.areas.length > 0
        ? grid.areas.map((area) => (
            <div
              key={area.name}
              className="flex min-h-8 min-w-0 items-center justify-center overflow-hidden rounded-sm p-1 font-mono text-xs"
              style={{ gridArea: area.name, ...fill(hues.get(area.name) ?? 0) }}
            >
              {area.name}
            </div>
          ))
        : Array.from({ length: grid.rowCount * grid.columnCount }, (_, index) => (
            <div
              key={index}
              className="flex min-h-8 min-w-0 items-center justify-center rounded-sm bg-sunken font-mono text-xs text-ink-soft"
            >
              {index + 1}
            </div>
          ))}
    </div>
  );
}

export default function CssGridGenerator() {
  const { values, set, reset, pristine } = useFieldValues(fields, { persist: 'hash' });
  const [brush, setBrush] = useState<string>(s.defaultBrush);
  const [mode, setMode] = useState<Brush>('paint');
  const [drag, setDrag] = useState<{ from: Cell; to: Cell } | null>(null);
  const activeDrag = useRef<ActiveDrag | null>(null);
  const [anchor, setAnchor] = useState<Cell | null>(null);
  const [paintError, setPaintError] = useState<unknown>(null);
  const [removed, setRemoved] = useState<string[]>([]);

  let grid: Grid | null = null;
  let gridError: unknown = null;
  let css = '';
  let html = '';
  try {
    grid = readGrid(values);
    css = buildCss(grid, values);
    html = buildHtml(grid, values.selector);
  } catch (error) {
    gridError = error;
  }
  const fitted = gridError ? fitAreaText(values) : null;

  function paint(from: Cell, to: Cell) {
    if (!grid) return;
    try {
      const result = paintCells(grid.cells, from, to, mode === 'erase' ? null : brush.trim());
      set('areas', areaText(result.cells));
      setRemoved(result.removed);
      setPaintError(null);
    } catch (error) {
      setPaintError(error);
    }
  }

  function endDrag(pointerId: number, commit: boolean) {
    const current = activeDrag.current;
    if (!current || current.pointer !== pointerId) return;
    activeDrag.current = null;
    if (commit) paint(current.from, current.to);
    setDrag(null);
  }

  const finishWindowDrag = useEffectEvent((event: PointerEvent) => {
    endDrag(event.pointerId, event.type === 'pointerup');
  });

  const isDragging = drag !== null;

  useEffect(() => {
    if (!isDragging) return;
    const handle = (event: PointerEvent) => finishWindowDrag(event);
    window.addEventListener('pointerup', handle);
    window.addEventListener('pointercancel', handle);
    return () => {
      window.removeEventListener('pointerup', handle);
      window.removeEventListener('pointercancel', handle);
    };
  }, [isDragging]);

  function startDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (activeDrag.current) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    const cell = cellFromElement(event.target instanceof Element ? event.target : null);
    if (!cell) return;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // A pointer the browser does not track cannot be captured; the drag still works.
    }
    setAnchor(null);
    activeDrag.current = { pointer: event.pointerId, from: cell, to: cell };
    setDrag({ from: cell, to: cell });
  }

  function moveDrag(event: ReactPointerEvent<HTMLDivElement>) {
    const current = activeDrag.current;
    if (!current || current.pointer !== event.pointerId) return;
    const hit =
      typeof document.elementFromPoint === 'function'
        ? cellFromElement(document.elementFromPoint(event.clientX, event.clientY))
        : null;
    if (!hit) return;
    if (hit.row === current.to.row && hit.column === current.to.column) return;
    current.to = hit;
    setDrag({ from: current.from, to: hit });
  }

  function keyboardPick(cell: Cell) {
    if (!anchor) {
      setAnchor(cell);
      return;
    }
    paint(anchor, cell);
    setAnchor(null);
  }

  const selection = drag ?? (anchor ? { from: anchor, to: anchor } : null);
  const hues = new Map(grid?.areas.map((area, index) => [area.name, areaHue(index)]) ?? []);

  return (
    <ToolLayout className="lg:grid lg:grid-cols-[minmax(0,21rem)_minmax(0,1fr)] lg:items-start">
      <div className="flex min-w-0 flex-col gap-4 max-lg:order-2">
        <Pane
          title={s.controlsTitle}
          actions={
            <IconButton
              label={s.reset}
              icon={<RotateCcw aria-hidden="true" />}
              disabled={pristine}
              onClick={reset}
            />
          }
        >
          <FieldsForm fields={fields} values={values} onChange={set} layout="stack" />
        </Pane>
      </div>

      <div className="flex min-w-0 flex-col gap-4 max-lg:order-1">
        {gridError ? (
          <ErrorNotice
            error={gridError}
            actions={
              fitted !== null ? (
                <Button size="sm" onClick={() => set('areas', fitted)}>
                  {s.fitAreas}
                </Button>
              ) : undefined
            }
          />
        ) : null}

        {grid ? (
          <>
            <Pane title={s.editorTitle}>
              <div className="flex flex-col gap-3">
                <div className="flex flex-wrap items-end gap-3">
                  <Segmented label={s.mode} value={mode} options={BRUSHES} onChange={setMode} />
                  {mode === 'paint' ? (
                    <TextInput
                      label={s.brush}
                      value={brush}
                      mono
                      maxLength={40}
                      onChange={setBrush}
                      className="w-40"
                    />
                  ) : null}
                  <Button
                    variant="ghost"
                    onClick={() => {
                      set('areas', areaText(emptyCells(grid.rowCount, grid.columnCount)));
                      setRemoved([]);
                    }}
                  >
                    {s.clearAreas}
                  </Button>
                </div>
                <div
                  className="grid touch-none gap-1 select-none"
                  style={{
                    gridTemplateColumns: `repeat(${grid.columnCount}, minmax(0, 1fr))`,
                    WebkitTouchCallout: 'none',
                  }}
                  onPointerDown={startDrag}
                  onPointerMove={moveDrag}
                  onPointerUp={(event) => endDrag(event.pointerId, true)}
                  onPointerCancel={(event) => endDrag(event.pointerId, false)}
                  onLostPointerCapture={(event) => endDrag(event.pointerId, false)}
                >
                  {grid.cells.map((row, r) =>
                    row.map((name, c) => {
                      const cell = { row: r, column: c };
                      const selected = selection
                        ? within(cell, selection.from, selection.to)
                        : false;
                      return (
                        <button
                          key={`${r}-${c}`}
                          type="button"
                          data-cell=""
                          data-row={r}
                          data-col={c}
                          aria-label={s.cellLabel(r + 1, c + 1, name)}
                          className={
                            selected
                              ? 'h-11 min-w-0 truncate rounded-sm border-2 border-accent px-1 font-mono text-xs outline-offset-2'
                              : 'h-11 min-w-0 truncate rounded-sm border border-line px-1 font-mono text-xs text-ink-faint outline-offset-2'
                          }
                          style={name !== null ? fill(hues.get(name) ?? 0) : undefined}
                          onClick={(event) => {
                            // A pointer paints on release; detail 0 is a keyboard press.
                            if (event.detail === 0) keyboardPick(cell);
                          }}
                          onKeyDown={(event) => {
                            if (event.key === 'Escape') setAnchor(null);
                          }}
                        >
                          {name ?? '·'}
                        </button>
                      );
                    }),
                  )}
                </div>
                <p className="text-sm text-ink-soft" aria-live="polite">
                  {anchor ? s.anchorSet(anchor.row + 1, anchor.column + 1) : s.editorHint}
                </p>
                {paintError ? <ErrorNotice error={paintError} /> : null}
                {removed.length > 0 ? (
                  <Notice tone="warn" role="status">
                    {s.removed(removed.join(', '))}
                  </Notice>
                ) : null}
              </div>
            </Pane>

            <Pane title={s.previewTitle}>
              <Preview grid={grid} columnGap={values.columnGap} rowGap={values.rowGap} />
            </Pane>

            <CodePane title={s.cssTitle} text={css} />
            <CodePane title={s.htmlTitle} text={html} />
          </>
        ) : null}
      </div>
    </ToolLayout>
  );
}
