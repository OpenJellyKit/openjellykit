'use client';

import { Eraser, Search, SquarePlus, Trash2, Undo2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Mark } from '@/engines/page-marks';
import { placeRuns, type Matrix } from '@/engines/pdf-text';
import { isAbortError, ToolError } from '@/lib/errors';
import { bytesToBlob, canvasToBlob, context2d, createCanvas } from '@/lib/files';
import { code } from '@/lib/strings';
import { createWorkerClient, transfer } from '@/lib/worker';
import {
  Button,
  Dropzone,
  ErrorNotice,
  FieldsForm,
  IconButton,
  LazyResultBar,
  Notice,
  Pane,
  preloadResultBar,
  ProgressBar,
  Segmented,
  Select,
  TextInput,
  Toggle,
  useFieldValues,
  useRunShortcut,
  useToolRuntime,
} from '@/ui';
import {
  drawPage,
  PageNav,
  PasswordPrompt,
  PdfStage,
  releaseCanvas,
  usePdfFile,
  type OpenedPdf,
  type StageMark,
} from '@/ui/pdf-stage';
import {
  checkBoxes,
  chosenDpi,
  cleanLabel,
  fillColors,
  findMarks,
  labelSize,
  MOST_BOXES,
  MOST_MATCHES,
  newMarks,
  pagesToFlatten,
  redactedName,
  redactionRects,
  searchFor,
  STARTING_MARK,
  summarize,
  type Measure,
  type PageImage,
  type RedactBox,
  type SearchKind,
} from './logic';
import { fields, type Options } from './options';
import type { RedactWorkerApi } from './redact.worker';
import { s } from './strings';

/*
 * The redaction desk. Boxes are drawn on the page or placed from a search;
 * nothing is removed until Save. Then every page with a box is drawn afresh
 * by pdf.js, the boxes are painted into its pixels, and that picture takes
 * the page's place in a new document built in a worker. A box is never laid
 * over text that is still there.
 */

const worker = createWorkerClient<RedactWorkerApi>(
  () => new Worker(new URL('./redact.worker.ts', import.meta.url), { type: 'module' }),
);

/** JPEG quality of a flattened page: text stays crisp, files stay reasonable. */
const PAGE_QUALITY = 0.9;
/** Changes to one box closer together than this are one step to undo: a drag, a held key. */
const GESTURE_MS = 800;
const LABEL_FACE = code`"Helvetica Neue", "Segoe UI", Arial, sans-serif`;

// A pending redaction is shown in fixed on-paper colours: paper is white in both themes.
const PENDING_EDGE = '#b3261e';
const PENDING_FILL = 'rgba(179, 38, 30, 0.2)';

type Progress = { fraction: number | null; label: string };
type Saved = {
  name: string;
  blob: Blob;
  boxes: number;
  flattened: number;
  kept: number;
  /** Kept pages that had to be flattened as well, because they could not be checked. */
  extra: number;
  reduced: { count: number; dpi: number } | null;
  fill: Options['fill'];
  label: string;
};
type SearchNote = { tone: 'ok' | 'info' | 'warn'; text: string };

const KINDS: readonly { value: SearchKind; label: string }[] = [
  { value: 'text', label: s.kindText },
  { value: 'email', label: s.kindEmail },
  { value: 'ssn', label: s.kindSsn },
  { value: 'number', label: s.kindNumber },
];
const SCOPES: readonly { value: 'page' | 'document'; label: string }[] = [
  { value: 'page', label: s.scopePage },
  { value: 'document', label: s.scopeDocument },
];

/** Widths of text as a plain sans face draws it: good enough to place a match inside its run. */
function canvasMeasure(): Measure {
  const context = context2d(createCanvas(1, 1));
  context.font = code`16px sans-serif`;
  return (text) => context.measureText(text).width;
}

/** Paints the boxes of one page into its pixels: solid fill first, then the label where it fits. */
function paintBoxes(
  canvas: HTMLCanvasElement,
  marks: readonly Mark[],
  options: Pick<Options, 'fill' | 'label'>,
  dpi: number,
): void {
  const context = canvas.getContext('2d');
  if (!context) throw new ToolError(s.noCanvas, { detail: s.noCanvasDetail });
  // Whatever state drawing the page left behind, a box is opaque and exactly where it is put.
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.globalAlpha = 1;
  context.globalCompositeOperation = 'source-over';
  context.filter = 'none';
  const colors = fillColors(options.fill);
  const rects = redactionRects(marks, canvas);
  context.fillStyle = colors.fill;
  for (const rect of rects) context.fillRect(rect.x, rect.y, rect.width, rect.height);
  const label = cleanLabel(options.label);
  if (label === '') return;
  context.font = code`600 100px ${LABEL_FACE}`;
  const perPixel = context.measureText(label).width / 100;
  context.fillStyle = colors.text;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  for (const rect of rects) {
    const size = labelSize(rect, perPixel, dpi);
    if (size === null) continue;
    context.font = code`600 ${size}px ${LABEL_FACE}`;
    context.fillText(label, rect.x + rect.width / 2, rect.y + rect.height / 2);
  }
}

export default function RedactEditor({
  file,
  refusal,
  warning,
  onChooseFiles,
}: {
  file: File;
  refusal: unknown;
  warning: string | null;
  onChooseFiles: (files: File[]) => void;
}) {
  const runtime = useToolRuntime();
  const { values, set } = useFieldValues(fields);
  const { state, unlock } = usePdfFile(file);
  const [page, setPage] = useState(1);
  const [boxes, setBoxes] = useState<RedactBox[]>([]);
  const [past, setPast] = useState<RedactBox[][]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [drawing, setDrawing] = useState(true);
  const [kind, setKind] = useState<SearchKind>('text');
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<'page' | 'document'>('document');
  const [matchCase, setMatchCase] = useState(false);
  const [searching, setSearching] = useState<Progress | null>(null);
  const [searchNote, setSearchNote] = useState<SearchNote | null>(null);
  const [problem, setProblem] = useState<unknown>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [startedWithFocus, setStartedWithFocus] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const minted = useRef(0);
  const lastEdit = useRef<{ id: string; at: number }>({ id: '', at: 0 });
  const job = useRef<AbortController | null>(null);
  const hunt = useRef<AbortController | null>(null);
  const mounted = useRef(true);

  // A new PDF starts a new desk: no box drawn on the last one belongs on this one.
  const [shownFile, setShownFile] = useState(file);
  if (shownFile !== file) {
    setShownFile(file);
    setPage(1);
    setBoxes([]);
    setPast([]);
    setSelected(null);
    setSearching(null);
    setSearchNote(null);
    setProblem(null);
    setProgress(null);
    setSaved(null);
  }

  // Work in flight belongs to one document: it is stopped when that document goes.
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      job.current?.abort();
      job.current = null;
      hunt.current?.abort();
      hunt.current = null;
      worker.terminate();
    };
  }, [file]);

  const opened: OpenedPdf | null = state.status === 'ready' ? state : null;
  const pageCount = opened?.pageCount ?? 1;
  const current = Math.min(page, pageCount);
  const running = progress !== null;
  const busy = running || searching !== null;
  const locked = opened !== null && opened.protection !== 'none';
  const all = values.flattenAll || locked;

  const numbered = useMemo(
    () => boxes.map((box, index) => ({ box, label: s.boxLabel(index + 1) })),
    [boxes],
  );
  const marks: StageMark[] = numbered
    .filter(({ box }) => box.page === current)
    .map(({ box, label }) => ({ id: box.id, mark: box.mark, label, handles: 'all' }));
  const totals = summarize(boxes);

  /** One step that Undo takes back: what the boxes were before it. */
  function commit(next: RedactBox[]) {
    setPast((before) => [...before.slice(-99), boxes]);
    setBoxes(next);
    setSaved(null);
    setProblem(null);
  }

  function mint(): string {
    minted.current += 1;
    return `b${minted.current}`;
  }

  function add(mark: Mark, focus = false) {
    if (!opened || busy) return;
    if (boxes.length >= MOST_BOXES) {
      setProblem(new ToolError(s.tooManyBoxes(MOST_BOXES)));
      return;
    }
    const id = mint();
    lastEdit.current = { id: '', at: 0 };
    commit([...boxes, { id, page: current, mark }]);
    setSelected(id);
    setSearchNote(null);
    // A box is on a page: a result is likely, so the bar that will hold it is fetched now.
    preloadResultBar();
    if (focus) {
      // The new box takes the keyboard, so the arrow keys move it straight away.
      requestAnimationFrame(() => {
        stage.current
          ?.querySelector<HTMLButtonElement>(`[data-stage-mark="${id}"] button`)
          ?.focus();
      });
    }
  }

  function change(id: string, mark: Mark) {
    const now = performance.now();
    const sameGesture = lastEdit.current.id === id && now - lastEdit.current.at < GESTURE_MS;
    lastEdit.current = { id, at: now };
    const next = boxes.map((box) => (box.id === id ? { ...box, mark } : box));
    if (sameGesture) {
      setBoxes(next);
      setSaved(null);
    } else commit(next);
  }

  function remove(id: string) {
    lastEdit.current = { id: '', at: 0 };
    commit(boxes.filter((box) => box.id !== id));
    setSelected((before) => (before === id ? null : before));
  }

  function undo() {
    const before = past[past.length - 1];
    if (!before) return;
    lastEdit.current = { id: '', at: 0 };
    setPast(past.slice(0, -1));
    setBoxes(before);
    setSelected(null);
    setSaved(null);
    setProblem(null);
  }

  function clear(only?: number) {
    lastEdit.current = { id: '', at: 0 };
    commit(only === undefined ? [] : boxes.filter((box) => box.page !== only));
    setSelected(null);
    setSearchNote(null);
  }

  async function markMatches() {
    if (!opened || busy) return;
    hunt.current?.abort();
    const controller = new AbortController();
    hunt.current = controller;
    const { signal } = controller;
    setProblem(null);
    setSearchNote(null);
    try {
      const search = searchFor(kind, query, { matchCase });
      const measure = canvasMeasure();
      const pages =
        scope === 'page' ? [current] : Array.from({ length: pageCount }, (_unused, at) => at + 1);
      const added: RedactBox[] = [];
      const hit = new Set<number>();
      let found = 0;
      let anyText = false;
      for (const number of pages) {
        signal.throwIfAborted();
        if (found >= MOST_MATCHES || boxes.length + added.length >= MOST_BOXES) break;
        setSearching({
          fraction: pages.length > 1 ? (number - 1) / pages.length : null,
          label: s.searching(number, pageCount),
        });
        const proxy = await opened.pdf.getPage(number);
        let runs: ReturnType<typeof placeRuns>;
        let viewport: ReturnType<typeof proxy.getViewport>;
        try {
          viewport = proxy.getViewport({ scale: 1 });
          const content = await proxy.getTextContent();
          signal.throwIfAborted();
          runs = placeRuns(content.items, viewport.transform as unknown as Matrix);
        } finally {
          proxy.cleanup();
        }
        if (runs.some((run) => run.text.trim() !== '')) anyText = true;
        const here = findMarks(runs, search, viewport, measure, MOST_MATCHES - found);
        found += here.length;
        const room = MOST_BOXES - boxes.length - added.length;
        for (const mark of newMarks(here, number, [...boxes, ...added]).slice(0, room)) {
          added.push({ id: mint(), page: number, mark });
          hit.add(number);
        }
      }
      if (signal.aborted || !mounted.current) return;
      if (added.length > 0) {
        lastEdit.current = { id: '', at: 0 };
        commit([...boxes, ...added]);
        setSelected(null);
        preloadResultBar();
        // The first match is brought into view when it is on another page.
        const first = added[0];
        if (first && !hit.has(current)) setPage(first.page);
      }
      setSearchNote(
        found >= MOST_MATCHES
          ? { tone: 'warn', text: s.truncated(MOST_MATCHES) }
          : added.length > 0
            ? { tone: 'ok', text: s.matchesMarked(added.length, hit.size) }
            : found > 0
              ? { tone: 'info', text: s.matchesAlready(found) }
              : { tone: 'info', text: anyText ? s.noMatches : s.noMatchesScanned },
      );
    } catch (error) {
      if (mounted.current && !signal.aborted && !isAbortError(error)) setProblem(error);
    } finally {
      if (hunt.current === controller) {
        hunt.current = null;
        if (mounted.current) setSearching(null);
      }
    }
  }

  function cancel() {
    job.current?.abort();
    job.current = null;
    setProgress(null);
  }

  async function save() {
    if (!opened || busy) return;
    job.current?.abort();
    const controller = new AbortController();
    job.current = controller;
    const { signal } = controller;
    const report = (next: Progress) => {
      if (job.current === controller && !signal.aborted) setProgress(next);
    };
    setProblem(null);
    setSaved(null);
    setSelected(null);
    setProgress({ fraction: null, label: s.reading });
    try {
      const dpi = chosenDpi(values);
      checkBoxes(boxes, pageCount);
      if (!all && boxes.length === 0) {
        throw new ToolError(s.nothingToRedact, { detail: s.nothingToRedactDetail });
      }
      let flatten = pagesToFlatten(boxes, pageCount, all);
      let extra: number[] = [];
      if (flatten.length < pageCount) {
        // A page that is kept is checked first: one that cannot be is flattened as well.
        report({ fraction: null, label: s.checking });
        const wanted = new Set(flatten);
        const keep = Array.from({ length: pageCount }, (_unused, at) => at + 1).filter(
          (number) => !wanted.has(number),
        );
        extra = await worker.run((api) => api.unverifiable(opened.bytes, keep), signal);
        flatten = pagesToFlatten(boxes, pageCount, false, extra);
      }

      const { rasterSize } = await import('@/engines/pdf-page-raster');
      const images: PageImage[] = [];
      const reduced: number[] = [];
      let lowest = dpi;
      for (const [done, number] of flatten.entries()) {
        signal.throwIfAborted();
        report({
          fraction: done / flatten.length,
          label: s.flatteningPage(done + 1, flatten.length),
        });
        let used = dpi;
        const { canvas, shown } = await drawPage(
          opened.pdf,
          number,
          (size) => {
            const pixels = rasterSize(size.width, size.height, dpi);
            if (pixels.reduced) reduced.push(number);
            used = pixels.dpi;
            lowest = Math.min(lowest, pixels.dpi);
            return pixels;
          },
          signal,
        );
        try {
          paintBoxes(
            canvas,
            boxes.filter((box) => box.page === number).map((box) => box.mark),
            values,
            used,
          );
          const jpeg = await canvasToBlob(canvas, 'image/jpeg', PAGE_QUALITY);
          images.push({
            page: number,
            width: shown.width,
            height: shown.height,
            jpeg: new Uint8Array(await jpeg.arrayBuffer()),
          });
        } finally {
          releaseCanvas(canvas);
        }
      }
      signal.throwIfAborted();
      report({ fraction: null, label: s.building });
      // With every page a picture the original is not needed, and is not handed over.
      const source = flatten.length === pageCount ? null : opened.bytes;
      const result = await worker.run(
        (api) =>
          api.build(
            source,
            pageCount,
            transfer(
              images,
              images.map((image) => image.jpeg.buffer),
            ),
            { stripMetadata: values.stripMetadata },
          ),
        signal,
      );
      if (signal.aborted) return;
      setSaved({
        name: redactedName(opened.file.name),
        blob: bytesToBlob(result.bytes, 'application/pdf'),
        boxes: boxes.length,
        flattened: result.flattened,
        kept: result.kept,
        extra: extra.length,
        reduced: reduced.length > 0 ? { count: reduced.length, dpi: lowest } : null,
        fill: values.fill,
        label: cleanLabel(values.label),
      });
    } catch (error) {
      if (!signal.aborted && !isAbortError(error)) setProblem(error);
    } finally {
      if (job.current === controller) {
        job.current = null;
        worker.terminate();
        setProgress(null);
      }
    }
  }

  const outputs = useMemo(() => (saved ? [{ name: saved.name, blob: saved.blob }] : []), [saved]);
  const canSave = opened !== null && !busy && (boxes.length > 0 || all);
  const runKeys = useRunShortcut(
    canSave
      ? () => {
          setStartedWithFocus(false);
          void save();
        }
      : undefined,
  );
  const showBar = running || saved !== null;
  const bakedColors = saved ? fillColors(saved.fill) : null;

  return (
    <>
      <Dropzone
        accept={runtime?.files?.accept}
        multiple={false}
        compact
        disabled={running}
        onFiles={onChooseFiles}
        title={s.dropTitle}
        hint={s.dropHint}
      />
      {refusal ? <ErrorNotice error={refusal} /> : null}
      {warning ? <Notice tone="warn">{warning}</Notice> : null}

      {state.status === 'opening' ? <ProgressBar value={null} label={s.opening} /> : null}
      {state.status === 'failed' ? <ErrorNotice error={state.error} /> : null}
      {state.status === 'locked' ? (
        <PasswordPrompt
          name={file.name}
          note={s.protectedNote}
          wrongPassword={state.wrongPassword}
          trying={state.trying}
          onSubmit={unlock}
        />
      ) : null}

      {opened ? (
        <>
          {locked ? <Notice tone="warn">{s.protectedNotice}</Notice> : null}
          <div className="grid gap-4 lg:grid-cols-[minmax(0,21rem)_minmax(0,1fr)] lg:items-start">
            <div className="flex min-w-0 flex-col gap-4 max-lg:order-2">
              <Pane title={s.searchTitle}>
                <form
                  className="flex flex-col gap-4"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void markMatches();
                  }}
                >
                  <Select label={s.lookFor} value={kind} onChange={setKind} options={KINDS} />
                  {kind === 'text' ? (
                    <>
                      <TextInput
                        label={s.query}
                        value={query}
                        onChange={setQuery}
                        placeholder={s.queryPlaceholder}
                        autoComplete="off"
                        spellCheck={false}
                      />
                      <Toggle label={s.matchCase} checked={matchCase} onChange={setMatchCase} />
                    </>
                  ) : null}
                  <Segmented label={s.scope} value={scope} onChange={setScope} options={SCOPES} />
                  <Button type="submit" icon={<Search aria-hidden="true" />} disabled={busy}>
                    {s.markMatches}
                  </Button>
                  {searching ? (
                    <ProgressBar value={searching.fraction} label={searching.label} />
                  ) : null}
                  <div role="status">
                    {searchNote ? <Notice tone={searchNote.tone}>{searchNote.text}</Notice> : null}
                  </div>
                  <p className="text-xs text-ink-soft">{s.searchNote}</p>
                </form>
              </Pane>

              <Pane title={s.optionsTitle}>
                <FieldsForm
                  fields={fields}
                  values={values}
                  onChange={(key, value) => {
                    setSaved(null);
                    set(key, value);
                  }}
                  layout="stack"
                />
              </Pane>
            </div>

            <Pane
              title={s.documentTitle}
              flush
              className="max-lg:order-1"
              actions={
                <PageNav
                  page={current}
                  pageCount={pageCount}
                  marksHere={marks.length}
                  disabled={running}
                  onPage={(next) => {
                    setPage(Math.min(pageCount, Math.max(1, next)));
                    setSelected(null);
                  }}
                />
              }
              footer={
                <span role="status">
                  {boxes.length === 0
                    ? all
                      ? s.summaryEmptyAll
                      : s.summaryEmpty
                    : all
                      ? s.summaryAll(totals.boxes, totals.pages)
                      : s.summary(totals.boxes, totals.pages)}
                </span>
              }
            >
              <div className="flex flex-wrap items-center gap-1 border-b border-line px-2 py-1.5">
                <Button
                  size="sm"
                  icon={<SquarePlus aria-hidden="true" />}
                  disabled={busy}
                  onClick={() => add(STARTING_MARK, true)}
                >
                  {s.addBox}
                </Button>
                <IconButton
                  label={s.undo}
                  icon={<Undo2 aria-hidden="true" />}
                  disabled={busy || past.length === 0}
                  onClick={undo}
                />
                <IconButton
                  label={s.removeSelected}
                  icon={<Trash2 aria-hidden="true" />}
                  disabled={busy || selected === null}
                  onClick={() => (selected ? remove(selected) : undefined)}
                />
                <IconButton
                  label={s.clearPage}
                  icon={<Eraser aria-hidden="true" />}
                  disabled={busy || marks.length === 0}
                  onClick={() => clear(current)}
                />
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy || boxes.length === 0}
                  onClick={() => clear()}
                >
                  {s.clearAll}
                </Button>
              </div>
              <div
                ref={stage}
                className="flex flex-col gap-3 bg-sunken/60 p-3 inset-shadow-well sm:p-4"
              >
                <PdfStage
                  pdf={opened.pdf}
                  pageNumber={current}
                  label={s.pageLabel(current, pageCount)}
                  marks={marks}
                  selected={selected}
                  onSelect={setSelected}
                  onChange={change}
                  onRemove={remove}
                  onDraw={drawing && !busy ? (mark) => add(mark) : undefined}
                  onError={setProblem}
                  className="max-w-3xl"
                  renderMark={() =>
                    bakedColors && saved ? (
                      <span
                        className="pointer-events-none flex size-full items-center justify-center overflow-hidden text-[10px] leading-none font-semibold"
                        style={{ background: bakedColors.fill, color: bakedColors.text }}
                      >
                        <span aria-hidden="true" className="truncate px-0.5">
                          {saved.label}
                        </span>
                      </span>
                    ) : (
                      <span
                        className="pointer-events-none block size-full"
                        style={{
                          background: PENDING_FILL,
                          boxShadow: `inset 0 0 0 2px ${PENDING_EDGE}`,
                        }}
                      />
                    )
                  }
                />
                {/* Under a finger a drag on the page draws, so there is a way to scroll instead. */}
                <div className="hidden touch:block">
                  <Toggle
                    label={s.drawMode}
                    hint={s.drawModeHelp}
                    checked={drawing}
                    onChange={setDrawing}
                  />
                </div>
                <p className="text-xs text-ink-soft touch:hidden">{s.drawHint}</p>
                <p className="hidden text-xs text-ink-soft touch:block">{s.drawHintTouch}</p>
              </div>
            </Pane>
          </div>

          <p className="text-xs text-ink-soft touch:hidden">{s.keysHelp}</p>

          {showBar ? (
            <LazyResultBar
              region
              status={running ? 'working' : 'done'}
              headline={
                saved
                  ? saved.boxes > 0
                    ? s.doneHeadline(saved.boxes, saved.flattened)
                    : s.doneHeadlineNoBoxes(saved.flattened)
                  : s.save
              }
              detail={
                saved
                  ? saved.kept > 0
                    ? s.doneDetailMixed(saved.kept)
                    : s.doneDetailAll
                  : undefined
              }
              outputs={outputs}
              progress={progress?.fraction ?? null}
              progressLabel={progress?.label}
              onCancel={cancel}
              onRunAgain={canSave ? () => void save() : undefined}
              runAgainLabel={s.saveAgain}
              runShortcut={runKeys}
              takeFocus={startedWithFocus}
              next={runtime?.next}
            />
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="primary"
                size="lg"
                disabled={!canSave}
                aria-keyshortcuts="Control+Enter Meta+Enter"
                title={runKeys ? s.withShortcut(s.save, runKeys) : undefined}
                onClick={(event) => {
                  // The button gives way to the bar: if the keyboard was on it, Cancel takes it over.
                  setStartedWithFocus(document.activeElement === event.currentTarget);
                  void save();
                }}
              >
                {s.save}
              </Button>
            </div>
          )}
          {problem ? <ErrorNotice error={problem} /> : null}
          {saved && saved.extra > 0 ? (
            <Notice tone="warn" role="status">
              {s.alsoFlattened(saved.extra)}
            </Notice>
          ) : null}
          {saved?.reduced ? (
            <Notice tone="warn" role="status">
              {s.reducedPages(saved.reduced.count, saved.reduced.dpi)}
            </Notice>
          ) : null}
          {saved ? <Notice tone="info">{s.checkResult}</Notice> : null}
        </>
      ) : null}
    </>
  );
}
