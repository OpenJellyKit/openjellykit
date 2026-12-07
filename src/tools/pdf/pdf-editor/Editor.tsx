'use client';

import {
  ChevronLeft,
  ChevronRight,
  Eraser,
  Highlighter,
  MousePointer2,
  Pencil,
  Redo2,
  Shapes,
  Trash2,
  Type,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { markToBox, type Mark, type Point, type Size } from '@/engines/page-marks';
import { canvasTextRasterizer } from '@/engines/pdf-stamp';
import { isAbortError, ToolError } from '@/lib/errors';
import { bytesToBlob, canvasToBlob, context2d, createCanvas } from '@/lib/files';
import { code } from '@/lib/strings';
import { createWorkerClient } from '@/lib/worker';
import {
  Badge,
  Button,
  buttonClass,
  Dropzone,
  ErrorNotice,
  IconButton,
  LazyResultBar,
  Notice,
  preloadResultBar,
  ProgressBar,
  Select,
  useFieldValues,
  useRunShortcut,
  useToolRuntime,
} from '@/ui';
import {
  drawPage,
  PasswordPrompt,
  PdfStage,
  releaseCanvas,
  shownSize,
  usePdfFile,
  type OpenedPdf,
  type ShownSize,
  type StageMark,
} from '@/ui/pdf-stage';
import { Artwork, TextField } from './Artwork';
import { OptionsBar } from './Controls';
import { DrawLayer } from './DrawLayer';
import type { EditWorkerApi } from './edit.worker';
import {
  canRedo,
  canUndo,
  commit,
  countByPage,
  discard,
  draftDefault,
  draftText,
  drawingOf,
  drawPages,
  editedName,
  kindFor,
  labelAll,
  measureWith,
  MOST_EDITS,
  MOST_TEXT,
  rasterizeRuns,
  redo,
  restyle,
  stageWidth,
  startHistory,
  stepZoom,
  styleOf,
  summarize,
  textAt,
  textRoom,
  undo,
  withMark,
  withText,
  zoomPercent,
  ZOOM_STEPS,
  type Annotation,
  type Draft,
  type Face,
  type FontTable,
  type Measure,
  type Primitive,
  type TextNote,
  type Zoom,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

/*
 * The editing desk: tools along the top, the page under them. An edit is
 * placed on the page as a box the page stage moves and resizes; what it looks
 * like, and what is written into the file by pdf-lib in a worker, both come
 * from one list of things to draw (logic.ts), so the saved copy is the page
 * that was on screen.
 */

const saver = createWorkerClient<EditWorkerApi>(
  () => new Worker(new URL('./edit.worker.ts', import.meta.url), { type: 'module' }),
);
// A worker of its own: reading the fonts must not be ended by a save that is cancelled.
const fontReader = createWorkerClient<EditWorkerApi>(
  () => new Worker(new URL('./edit.worker.ts', import.meta.url), { type: 'module' }),
);

let fontTable: Promise<FontTable> | null = null;
/** The standard fonts' measures, read once for the life of the page. */
function loadFonts(): Promise<FontTable> {
  fontTable ??= fontReader
    .run((api) => api.fonts())
    .then(
      (table) => table,
      (error: unknown) => {
        // Forgotten, so the next document asks again.
        fontTable = null;
        throw error;
      },
    )
    .finally(() => fontReader.terminate());
  return fontTable;
}

/** The resolution a protected file's pages are drawn at when they must be saved as pictures. */
const FLATTEN_DPI = 200;
const FLATTEN_QUALITY = 0.9;
/** Changes to one edit closer together than this are one step to undo: a drag, a held key. */
const GESTURE_MS = 800;
/** A pointer that moved less than this (in CSS pixels) tapped; it did not drag. */
const TAP_SLOP = 4;
/** The page's shape until the first one is measured. */
const A4: Size = { width: 595, height: 842 };

const DEVICE_FACES: Record<Face, string> = {
  sans: code`sans-serif`,
  serif: code`serif`,
  mono: code`monospace`,
};

/** Widths of text the standard fonts cannot write, as the device's own font draws it. */
function deviceMeasure(): Measure['device'] {
  const context = context2d(createCanvas(1, 1));
  return (text, face, bold, size) => {
    context.font = code`${bold ? '700 ' : ''}100px ${DEVICE_FACES[face]}`;
    return (context.measureText(text).width * size) / 100;
  };
}

// What an edit draws does not change while the edit does not: kept per edit, dropped with it.
const drawn = new WeakMap<Annotation, { shown: Size; measure: Measure; items: Primitive[] }>();
function drawingFor(annotation: Annotation, shown: Size, measure: Measure): Primitive[] {
  const kept = drawn.get(annotation);
  if (kept && kept.shown === shown && kept.measure === measure) return kept.items;
  let items: Primitive[] = [];
  try {
    items = drawingOf(annotation, shown, measure);
  } catch {
    // An edit that cannot be drawn shows as an empty box; saving says what is wrong with it.
  }
  drawn.set(annotation, { shown, measure, items });
  return items;
}

const TOOLS = [
  { value: 'select', label: s.toolSelectLong, caption: s.toolSelect, Icon: MousePointer2 },
  { value: 'text', label: s.toolTextLong, caption: s.toolText, Icon: Type },
  { value: 'highlight', label: s.toolHighlightLong, caption: s.toolHighlight, Icon: Highlighter },
  { value: 'draw', label: s.toolDrawLong, caption: s.toolDraw, Icon: Pencil },
  { value: 'shape', label: s.toolShapeLong, caption: s.toolShape, Icon: Shapes },
  { value: 'whiteout', label: s.toolWhiteoutLong, caption: s.toolWhiteout, Icon: Eraser },
] as const;

type Progress = { fraction: number | null; label: string };
type Saved = {
  name: string;
  blob: Blob;
  edits: number;
  pages: number;
  flattened: boolean;
  reduced: { count: number; dpi: number } | null;
  imageRuns: number;
  hadDigitalSignature: boolean;
};

const markIdOf = (target: EventTarget | null): string | null =>
  target instanceof Element
    ? (target.closest('[data-stage-mark]')?.getAttribute('data-stage-mark') ?? null)
    : null;

export default function EditorDesk({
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
  const [table, setTable] = useState<FontTable | null>(null);
  const [history, setHistory] = useState(() => startHistory<readonly Annotation[]>([]));
  const [page, setPage] = useState(1);
  // The size of the page on show, with the page it belongs to: pages differ in size, and an
  // edit made in the moment after a page change must not take the last page's shape.
  const [measured, setMeasured] = useState<{ page: number; size: ShownSize } | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [zoom, setZoom] = useState<Zoom>('fit');
  const [room, setRoom] = useState(0);
  const [problem, setProblem] = useState<unknown>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [said, setSaid] = useState('');
  const [startedWithFocus, setStartedWithFocus] = useState(false);
  const ruler = useRef<HTMLDivElement>(null);
  const desk = useRef<HTMLDivElement>(null);
  const sizes = useRef(new Map<number, Size>());
  const minted = useRef(0);
  const typing = useRef(0);
  const burst = useRef({ base: '', at: 0, count: 0 });
  const press = useRef<{ id: string; wasSelected: boolean; x: number; y: number } | null>(null);
  const focusNext = useRef<string | null>(null);
  const job = useRef<AbortController | null>(null);

  useEffect(() => {
    let live = true;
    loadFonts().then(
      (next) => {
        if (live) setTable(next);
      },
      (error: unknown) => {
        if (live) setProblem(error);
      },
    );
    return () => {
      live = false;
    };
  }, []);

  // A save still running belongs to this document: it ends when the document goes.
  useEffect(
    () => () => {
      job.current?.abort();
      job.current = null;
      saver.terminate();
    },
    [],
  );

  // The keyboard goes to an edit that was just made or just finished, so arrow keys move it.
  useEffect(() => {
    const id = focusNext.current;
    if (!id) return;
    focusNext.current = null;
    desk.current
      ?.querySelector<HTMLElement>(code`[data-stage-mark="${id}"] button`)
      ?.focus({ preventScroll: true });
  });

  const measure = useMemo(() => (table ? measureWith(table, deviceMeasure()) : null), [table]);
  const opened: OpenedPdf | null = state.status === 'ready' ? state : null;
  const ready = opened !== null && measure !== null;

  // The column's width decides how wide "fit" is. The column is there once the desk is.
  useEffect(() => {
    const element = ruler.current;
    if (!element) return;
    const read = () => setRoom(Math.round(element.clientWidth));
    read();
    const observer = new ResizeObserver(read);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ready]);
  const pageCount = opened?.pageCount ?? 1;
  const current = Math.min(page, pageCount);
  const shown = measured?.page === current ? measured.size : null;
  const annotations = history.present;
  const running = progress !== null;
  const flattening = opened !== null && opened.protection !== 'none';

  const labels = useMemo(() => labelAll(annotations), [annotations]);
  const counts = useMemo(() => countByPage(annotations), [annotations]);
  const here = useMemo(
    () => annotations.filter((item) => item.page === current),
    [annotations, current],
  );
  const totals = summarize(annotations);
  const target = selected ? (here.find((item) => item.id === selected) ?? null) : null;
  const typingNote = here.find(
    (item): item is TextNote => item.kind === 'text' && item.id === editing,
  );
  const toolKind = kindFor(values);
  const effective: Options = target ? { ...values, ...styleOf(target) } : values;

  const width = stageWidth(zoom, shown ?? A4, room);
  const percent = zoomPercent(width, shown ?? A4);
  // The stage's frame has a hairline border; the page is drawn inside it.
  const scale = shown ? (width - 2) / shown.width : 1;

  const marks: StageMark[] = here.map((item) => ({
    id: item.id,
    mark: item.mark,
    label: labels.get(item.id) ?? '',
    handles:
      item.kind === 'highlight' ||
      item.kind === 'whiteout' ||
      item.kind === 'rect' ||
      item.kind === 'ellipse'
        ? 'all'
        : 'corners',
  }));

  function edited() {
    setSaved(null);
    setProblem(null);
  }

  function apply(
    next: (list: readonly Annotation[]) => readonly Annotation[],
    tag: string | null = null,
  ) {
    edited();
    setHistory((before) => commit(before, next(before.present), tag));
  }

  /** A tag that joins quick changes of one kind into one step to undo. */
  function burstTag(base: string): string {
    const now = performance.now();
    const last = burst.current;
    if (last.base !== base || now - last.at > GESTURE_MS) last.count += 1;
    last.base = base;
    last.at = now;
    return code`${base}#${last.count}`;
  }

  const typingTag = (id: string) => code`text:${id}:${typing.current}`;

  function add(draft: Draft, then: 'keep' | 'select' | 'edit') {
    if (annotations.length >= MOST_EDITS) {
      setProblem(new ToolError(s.tooManyEdits(MOST_EDITS)));
      return;
    }
    const id = code`e${(minted.current += 1)}`;
    const annotation = { ...draft, id, page: current } as Annotation;
    // A text box and the words typed into it right away are one step to undo.
    if (then === 'edit') typing.current += 1;
    apply((list) => [...list, annotation], then === 'edit' ? typingTag(id) : null);
    // An edit is on a page: a result is likely, so the bar that will hold it is fetched now.
    preloadResultBar();
    if (then === 'keep') return;
    setSelected(id);
    if (then === 'edit') {
      setEditing(id);
    } else {
      set('tool', 'select');
      focusNext.current = id;
    }
  }

  function placeText(point: Point) {
    if (!shown || !measure || running) return;
    add(draftText(point, shown, values, measure), 'edit');
  }

  /** With the text tool, a tap on a text box opens it; a tap anywhere else starts a new one. */
  function tapText(point: Point) {
    const hit = textAt(here, point);
    if (hit) startEditing(hit.id);
    else placeText(point);
  }

  function addDefault() {
    if (!toolKind || toolKind === 'ink' || !shown || !measure || running) return;
    const draft = draftDefault(toolKind, shown, values, measure);
    if (draft) add(draft, toolKind === 'text' ? 'edit' : 'select');
  }

  function moved(id: string, mark: Mark) {
    if (!shown || !measure) return;
    const tag = burstTag(code`mark:${id}`);
    apply(
      (list) => list.map((item) => (item.id === id ? withMark(item, mark, shown, measure) : item)),
      tag,
    );
  }

  function remove(id: string) {
    apply((list) => list.filter((item) => item.id !== id));
    setSelected((before) => (before === id ? null : before));
    setEditing((before) => (before === id ? null : before));
  }

  function startEditing(id: string) {
    typing.current += 1;
    setSelected(id);
    setEditing(id);
  }

  function typed(id: string, text: string) {
    if (!shown || !measure) return;
    apply(
      (list) =>
        list.map((item) =>
          item.id === id && item.kind === 'text'
            ? withText(item, text.slice(0, MOST_TEXT), shown, measure)
            : item,
        ),
      typingTag(id),
    );
  }

  function doneEditing(how: 'blur' | 'escape') {
    const id = editing;
    if (!id) return;
    setEditing(null);
    const note = annotations.find((item) => item.id === id);
    if (note?.kind !== 'text' || note.text.trim() !== '') {
      if (how === 'escape') focusNext.current = id;
      return;
    }
    // A box left empty is not an edit. Made and left in one go, it is as if it never was.
    const tag = typingTag(id);
    setHistory((before) => {
      const earlier = before.past[before.past.length - 1];
      if (before.tag === tag && earlier && !earlier.some((item) => item.id === id)) {
        return discard(before);
      }
      return commit(
        before,
        before.present.filter((item) => item.id !== id),
      );
    });
    setSelected((before) => (before === id ? null : before));
  }

  function style<K extends keyof Options>(key: K, value: Options[K]) {
    set(key, value);
    if (!target || !shown || !measure) return;
    const next = { ...effective, [key]: value };
    const tag = burstTag(code`style:${target.id}:${key}`);
    apply(
      (list) =>
        list.map((item) =>
          item.id === target.id ? restyle(item, key, next, shown, measure) : item,
        ),
      tag,
    );
  }

  function pickTool(tool: Options['tool']) {
    set('tool', tool);
    setSelected(null);
    setEditing(null);
  }

  function goTo(next: number) {
    setPage(Math.min(pageCount, Math.max(1, next)));
    setSelected(null);
    setEditing(null);
  }

  function stepHistory(step: typeof undo) {
    edited();
    setEditing(null);
    setHistory((before) => step(before));
  }

  function clearPage() {
    if (here.length === 0) return;
    setSaid(s.clearedPage(here.length, current));
    apply((list) => list.filter((item) => item.page !== current));
    setSelected(null);
    setEditing(null);
  }

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || running || !(event.metaKey || event.ctrlKey) || event.altKey) {
      return;
    }
    // In a field, the same keys undo typing: that is the browser's to do.
    const target = event.target instanceof Element ? event.target : null;
    if (target?.closest('input, textarea, select, [contenteditable]')) return;
    const key = event.key.toLowerCase();
    if (key === 'z') {
      event.preventDefault();
      stepHistory(event.shiftKey ? redo : undo);
    } else if (key === 'y') {
      event.preventDefault();
      stepHistory(redo);
    }
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event);
    document.addEventListener('keydown', listener);
    return () => document.removeEventListener('keydown', listener);
  }, []);

  function cancel() {
    job.current?.abort();
    job.current = null;
    setProgress(null);
  }

  /** A protected file cannot be written into, so its pages are drawn and saved as pictures. */
  async function flatten(source: OpenedPdf, signal: AbortSignal, report: (p: Progress) => void) {
    const { createRasterPdf, rasterSize } = await import('@/engines/pdf-page-raster');
    const writer = await createRasterPdf();
    const reduced: number[] = [];
    let lowest = FLATTEN_DPI;
    for (let number = 1; number <= source.pageCount; number += 1) {
      signal.throwIfAborted();
      report({
        fraction: (number - 1) / source.pageCount,
        label: s.flatteningPage(number, source.pageCount),
      });
      const { canvas, shown: size } = await drawPage(
        source.pdf,
        number,
        (pageSize) => {
          const pixels = rasterSize(pageSize.width, pageSize.height, FLATTEN_DPI);
          if (pixels.reduced) reduced.push(number);
          lowest = Math.min(lowest, pixels.dpi);
          return pixels;
        },
        signal,
      );
      try {
        const jpeg = await canvasToBlob(canvas, 'image/jpeg', FLATTEN_QUALITY);
        await writer.addPage(size.width, size.height, {
          kind: 'jpeg',
          bytes: new Uint8Array(await jpeg.arrayBuffer()),
        });
      } finally {
        releaseCanvas(canvas);
      }
    }
    signal.throwIfAborted();
    return {
      bytes: await writer.save(),
      reduced: reduced.length > 0 ? { count: reduced.length, dpi: lowest } : null,
    };
  }

  async function save() {
    if (!opened || !measure || running) return;
    const edits = annotations.filter((item) => item.kind !== 'text' || item.text.trim() !== '');
    if (edits.length === 0) {
      setProblem(new ToolError(s.nothingToSave));
      return;
    }
    job.current?.abort();
    const controller = new AbortController();
    job.current = controller;
    const { signal } = controller;
    const report = (next: Progress) => {
      if (job.current === controller && !signal.aborted) setProgress(next);
    };
    setProblem(null);
    setSaved(null);
    // Saving from the keyboard can come while words are being typed: the typing ends first.
    doneEditing('blur');
    setProgress({ fraction: null, label: s.reading });
    try {
      // Every page with an edit was on show when the edit was made, so its size is known.
      const known = new Map(sizes.current);
      for (const { page: on } of edits) {
        if (!known.has(on)) known.set(on, await shownSize(opened.pdf, on));
      }
      const laid = drawPages(edits, known, measure);
      report({ fraction: null, label: s.drawingText });
      const ready = await rasterizeRuns(laid, canvasTextRasterizer(), signal);
      let source = opened.bytes;
      let reduced: Saved['reduced'] = null;
      if (opened.protection !== 'none') {
        const made = await flatten(opened, signal, report);
        source = made.bytes;
        reduced = made.reduced;
      }
      if (signal.aborted) return;
      report({ fraction: null, label: s.writing });
      const result = await saver.run(
        // The worker gets copies: the document stays open here for another save.
        (api) => api.edit(source, ready.drawings, ready.images),
        signal,
      );
      if (signal.aborted) return;
      const count = summarize(edits);
      setSaved({
        name: editedName(opened.file.name),
        blob: bytesToBlob(result.bytes, 'application/pdf'),
        edits: count.edits,
        pages: count.pages,
        flattened: opened.protection !== 'none',
        reduced,
        imageRuns: ready.imageRuns,
        hadDigitalSignature: result.hadDigitalSignature,
      });
    } catch (error) {
      if (!signal.aborted && !isAbortError(error)) setProblem(error);
    } finally {
      if (job.current === controller) {
        job.current = null;
        saver.terminate();
        setProgress(null);
      }
    }
  }

  const outputs = useMemo(() => (saved ? [{ name: saved.name, blob: saved.blob }] : []), [saved]);
  const canSave = opened !== null && measure !== null && annotations.length > 0 && !running;
  const runKeys = useRunShortcut(
    canSave
      ? () => {
          setStartedWithFocus(false);
          void save();
        }
      : undefined,
  );
  const showBar = running || saved !== null;
  const pageOptions = useMemo(
    () =>
      Array.from({ length: pageCount }, (_, index) => ({
        value: String(index + 1),
        label: s.pageOption(index + 1, pageCount, counts.get(index + 1) ?? 0),
      })),
    [pageCount, counts],
  );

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
      {opened && !measure && !problem ? <ProgressBar value={null} label={s.loadingFonts} /> : null}

      {opened && measure ? (
        <>
          {flattening ? (
            <Notice tone="warn">
              <p>{s.flattenedNotice}</p>
              <p className="mt-1">{s.flattenedHelp}</p>
            </Notice>
          ) : null}

          <section
            aria-label={s.documentTitle}
            data-editor=""
            className="flex min-w-0 flex-col overflow-hidden rounded-lg border border-line bg-surface shadow-lift"
          >
            {/*
              One bar where there is room. On a phone its two halves are rows of the section
              itself: the tools stay on top, and the page and zoom controls go under the page,
              so the page is not pushed off the screen by what surrounds it.
            */}
            <div className="order-1 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-line bg-sunken/60 px-2 py-1.5 max-sm:contents">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 max-sm:order-1 max-sm:border-b max-sm:border-line max-sm:bg-sunken/60 max-sm:px-2 max-sm:py-1.5">
                <div role="group" aria-label={s.toolsLabel} className="flex flex-wrap gap-0.5">
                  {TOOLS.map(({ value, label, caption, Icon }) => (
                    <IconButton
                      key={value}
                      label={label}
                      caption={caption}
                      icon={<Icon aria-hidden="true" />}
                      variant={values.tool === value ? 'secondary' : 'ghost'}
                      aria-pressed={values.tool === value}
                      data-tool-button={value}
                      disabled={running}
                      onClick={() => pickTool(value)}
                    />
                  ))}
                </div>
                <div role="group" aria-label={s.historyLabel} className="flex gap-0.5">
                  <IconButton
                    label={s.undo}
                    icon={<Undo2 aria-hidden="true" />}
                    aria-keyshortcuts="Control+Z Meta+Z"
                    disabled={running || !canUndo(history)}
                    onClick={() => stepHistory(undo)}
                  />
                  <IconButton
                    label={s.redo}
                    icon={<Redo2 aria-hidden="true" />}
                    aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z"
                    disabled={running || !canRedo(history)}
                    onClick={() => stepHistory(redo)}
                  />
                  <IconButton
                    label={s.clearPage}
                    icon={<Trash2 aria-hidden="true" />}
                    disabled={running || here.length === 0}
                    onClick={clearPage}
                  />
                </div>
              </div>
              <div className="ml-auto flex flex-wrap items-center gap-x-3 gap-y-1.5 max-sm:order-4 max-sm:ml-0 max-sm:justify-between max-sm:border-t max-sm:border-line max-sm:px-2 max-sm:py-1.5">
                <div role="group" aria-label={s.zoomLabel} className="flex items-center gap-0.5">
                  <IconButton
                    label={s.zoomOut}
                    icon={<ZoomOut aria-hidden="true" />}
                    disabled={percent <= ZOOM_STEPS[0]}
                    onClick={() => setZoom(stepZoom(percent, -1))}
                  />
                  <p
                    role="status"
                    data-zoom=""
                    className="min-w-11 text-center font-mono text-2xs text-ink-soft tabular"
                  >
                    {s.zoomValue(percent)}
                  </p>
                  <IconButton
                    label={s.zoomIn}
                    icon={<ZoomIn aria-hidden="true" />}
                    disabled={percent >= ZOOM_STEPS[ZOOM_STEPS.length - 1]!}
                    onClick={() => setZoom(stepZoom(percent, 1))}
                  />
                  <Button
                    size="sm"
                    variant={zoom === 'fit' ? 'secondary' : 'ghost'}
                    aria-label={s.zoomFitLong}
                    aria-pressed={zoom === 'fit'}
                    onClick={() => setZoom('fit')}
                  >
                    {s.zoomFit}
                  </Button>
                  <Button
                    size="sm"
                    variant={zoom === 100 ? 'secondary' : 'ghost'}
                    aria-label={s.zoomActualLong}
                    aria-pressed={zoom === 100}
                    onClick={() => setZoom(100)}
                  >
                    {s.zoomActual}
                  </Button>
                </div>
                <nav
                  aria-label={s.pagesLabel}
                  // A row of its own on a phone: beside the zoom buttons the page list has no room left.
                  className="flex min-w-0 items-center gap-0.5 max-sm:w-full"
                >
                  <IconButton
                    label={s.previousPage}
                    icon={<ChevronLeft aria-hidden="true" />}
                    disabled={running || current <= 1}
                    onClick={() => goTo(current - 1)}
                  />
                  <Select
                    hideLabel
                    label={s.pageSelect}
                    value={String(current)}
                    onChange={(next) => goTo(Number(next))}
                    options={pageOptions}
                    disabled={running}
                    className="w-52 max-sm:w-auto max-sm:min-w-0 max-sm:flex-1"
                  />
                  <IconButton
                    label={s.nextPage}
                    icon={<ChevronRight aria-hidden="true" />}
                    disabled={running || current >= pageCount}
                    onClick={() => goTo(current + 1)}
                  />
                  {here.length > 0 ? (
                    <Badge tone="info" className="ml-1 shrink-0 whitespace-nowrap max-sm:hidden">
                      <span data-page-edits="" aria-label={s.editsHereLong(here.length)}>
                        {s.editsHere(here.length)}
                      </span>
                    </Badge>
                  ) : null}
                </nav>
              </div>
            </div>

            <OptionsBar
              kind={target?.kind ?? toolKind}
              values={effective}
              onStyle={style}
              selected={target ? (labels.get(target.id) ?? null) : null}
              disabled={running || !shown}
              onAdd={addDefault}
              onEditText={() => target && startEditing(target.id)}
              onRemove={() => target && remove(target.id)}
            />

            <div className="order-2 scrollbar-slim overflow-x-auto bg-sunken/60 p-3 inset-shadow-well sm:p-4 lg:order-3">
              <div ref={ruler} className="h-0" />
              {room > 0 ? (
                <div
                  ref={desk}
                  data-desk=""
                  role="presentation"
                  className="relative mx-auto"
                  style={{ width }}
                  onPointerDownCapture={(event) => {
                    const id = markIdOf(event.target);
                    press.current = id
                      ? { id, wasSelected: selected === id, x: event.clientX, y: event.clientY }
                      : null;
                  }}
                  onPointerUp={(event) => {
                    const start = press.current;
                    press.current = null;
                    const id = markIdOf(event.target);
                    if (!id || (event.target as Element).closest('textarea')) return;
                    // Not every browser gives a clicked button the keyboard; arrow keys need it.
                    desk.current
                      ?.querySelector<HTMLElement>(code`[data-stage-mark="${id}"] button`)
                      ?.focus({ preventScroll: true });
                    const still =
                      start?.id === id &&
                      Math.hypot(event.clientX - start.x, event.clientY - start.y) < TAP_SLOP;
                    // A second tap on a text box that is already selected opens it for typing.
                    if (still && start.wasSelected && target?.id === id && target.kind === 'text') {
                      startEditing(id);
                    }
                  }}
                  onDoubleClick={(event) => {
                    const id = markIdOf(event.target);
                    const item = here.find((each) => each.id === id);
                    if (item?.kind === 'text' && editing !== item.id) startEditing(item.id);
                  }}
                  onKeyDown={(event) => {
                    if (event.key !== 'Enter' || event.defaultPrevented) return;
                    const id = markIdOf(event.target);
                    const item = here.find((each) => each.id === id);
                    if (item?.kind !== 'text') return;
                    event.preventDefault();
                    startEditing(item.id);
                  }}
                >
                  <PdfStage
                    pdf={opened.pdf}
                    pageNumber={current}
                    label={s.pageLabel(current, pageCount)}
                    marks={marks}
                    selected={selected}
                    onSelect={setSelected}
                    onChange={moved}
                    onRemove={remove}
                    onShown={(size) => {
                      sizes.current.set(current, size);
                      setMeasured((before) =>
                        before?.page === current &&
                        before.size.width === size.width &&
                        before.size.height === size.height
                          ? before
                          : { page: current, size },
                      );
                    }}
                    onError={setProblem}
                    renderMark={(item, active) => {
                      const edit = here.find((each) => each.id === item.id);
                      if (!edit || !shown) return null;
                      // While its words are typed, a text box is the field laid over the page.
                      if (edit.kind === 'text' && editing === edit.id) return null;
                      return (
                        <>
                          <Artwork
                            items={drawingFor(edit, shown, measure)}
                            view={markToBox(edit.mark, shown)}
                          />
                          {edit.kind === 'whiteout' && !active ? (
                            // Only here, never in the file: a white box on white paper must be findable.
                            <span
                              className="absolute inset-0 block"
                              style={{ outline: code`1px dashed rgba(17, 17, 17, 0.28)` }}
                            />
                          ) : null}
                        </>
                      );
                    }}
                  />
                  {toolKind && shown && !running ? (
                    <DrawLayer
                      key={toolKind}
                      kind={toolKind}
                      options={values}
                      shown={shown}
                      measure={measure}
                      onTap={tapText}
                      onDone={(draft) =>
                        add(
                          draft,
                          values.tool === 'highlight' || values.tool === 'draw' ? 'keep' : 'select',
                        )
                      }
                    />
                  ) : null}
                  {typingNote && shown ? (
                    // Outside the stage's marks, which are pictures to a screen reader: a field
                    // someone types in has to be reachable by one. Over the tool's sheet, so a
                    // click in the words moves the caret and a click beside them ends the typing.
                    <div className="pointer-events-none absolute inset-px overflow-hidden">
                      <div
                        className="absolute"
                        style={{
                          left: code`${typingNote.mark.x * 100}%`,
                          top: code`${typingNote.mark.y * 100}%`,
                        }}
                      >
                        <TextField
                          note={typingNote}
                          label={labels.get(typingNote.id) ?? ''}
                          scale={scale}
                          room={textRoom(typingNote, shown)}
                          onText={(text) => typed(typingNote.id, text)}
                          onDone={doneEditing}
                        />
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>

            <footer className="order-5 flex min-h-8 flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-3 py-1.5 font-mono text-2xs text-ink-faint tabular">
              <span role="status" data-summary="">
                {annotations.length === 0 ? s.summaryEmpty : s.summary(totals.edits, totals.pages)}
              </span>
              <span role="status" className="sr-only" data-page-indicator="">
                {s.pageLabel(current, pageCount)}
              </span>
              <span role="status" className="sr-only">
                {said}
              </span>
            </footer>
          </section>

          <p className="text-xs text-ink-soft touch:hidden">{s.keysHelp}</p>

          {showBar ? (
            <LazyResultBar
              region
              status={running ? 'working' : 'done'}
              headline={saved ? s.savedHeadline(saved.edits, saved.pages) : s.save}
              detail={saved ? (saved.flattened ? s.flattenedDetail : s.keptText) : undefined}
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
          {saved?.imageRuns ? (
            <Notice tone="info" role="status">
              {s.imageRuns(saved.imageRuns)}
            </Notice>
          ) : null}
          {saved?.reduced ? (
            <Notice tone="warn" role="status">
              {s.reducedPages(saved.reduced.count, saved.reduced.dpi)}
            </Notice>
          ) : null}
          {saved?.hadDigitalSignature ? (
            <Notice tone="warn" role="status">
              {s.hadDigitalSignature}
            </Notice>
          ) : null}
          <Notice
            tone="info"
            title={s.whiteoutTitle}
            actions={
              // In a tab of its own: following it must not throw away the edits made here.
              <a
                href={code`/pdf/redact-pdf/`}
                target="_blank"
                rel="noopener"
                className={buttonClass('secondary', 'sm')}
              >
                {s.openRedact}
              </a>
            }
          >
            {s.whiteoutNote}
          </Notice>
        </>
      ) : null}
      {problem ? <ErrorNotice error={problem} /> : null}
    </>
  );
}
