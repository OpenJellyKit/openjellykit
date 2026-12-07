'use client';

import {
  ArrowUpRight,
  Check,
  Download,
  Eraser,
  EyeOff,
  ImageIcon,
  ListOrdered,
  MousePointer2,
  Square,
  Trash2,
  Undo2,
} from 'lucide-react';
import { useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from 'react';
import { decodeBitmap, maxCanvasPixels, releaseCanvas } from '@/engines/image-canvas';
import { cx } from '@/lib/cx';
import { downloadBlob } from '@/lib/download';
import { isAbortError, ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import {
  Button,
  Dropzone,
  ErrorNotice,
  IconButton,
  LazyResultBar,
  Notice,
  Pane,
  preloadResultBar,
  Segmented,
  Spinner,
  StandingResult,
  ToolLayout,
  useDebouncedValue,
  useFieldValues,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import { useWritableFormat, WritableFormatNotice } from '@/ui/image-formats';
import { Controls } from './Controls';
import type { StageTool } from './annotate';
import { drawStudio } from './draw';
import { loadKit, readyKit, type Kit } from './kit';
import {
  amend,
  backdropOf,
  canUndo,
  checkSource,
  flattenColor,
  inkOn,
  layoutStudio,
  metricsOf,
  NO_MARKS,
  planExport,
  record,
  studioName,
  undo,
  type BarStyle,
  type History,
  type MarkKind,
  type Marks,
} from './logic';
import { fields as allFields } from './options';
import { Stage } from './Stage';
import { s } from './strings';

/** The format each choice writes, for offering only those this browser can. */
const TYPE_OF = { png: 'image/png', webp: 'image/webp', jpeg: 'image/jpeg' } as const;
/** PNG stays the starting choice: a screenshot is flat color and sharp text. */
const PREFERRED: readonly string[] = ['png'];

const TOOLS: readonly { id: StageTool; label: string; word: string; icon: ReactNode }[] = [
  {
    id: 'select',
    label: s.toolSelect,
    word: s.toolSelectWord,
    icon: <MousePointer2 aria-hidden="true" />,
  },
  {
    id: 'redact',
    label: s.toolRedact,
    word: s.toolRedactWord,
    icon: <EyeOff aria-hidden="true" />,
  },
  { id: 'box', label: s.toolBox, word: s.toolBoxWord, icon: <Square aria-hidden="true" /> },
  {
    id: 'arrow',
    label: s.toolArrow,
    word: s.toolArrowWord,
    icon: <ArrowUpRight aria-hidden="true" />,
  },
  {
    id: 'badge',
    label: s.toolBadge,
    word: s.toolBadgeWord,
    icon: <ListOrdered aria-hidden="true" />,
  },
];

const MARK_COLORS: readonly { value: string; label: string }[] = [
  { value: '#e5383b', label: s.colorRed },
  { value: '#f7b500', label: s.colorYellow },
  { value: '#1f9d55', label: s.colorGreen },
  { value: '#2f6fed', label: s.colorBlue },
  { value: '#16181d', label: s.colorBlack },
  { value: '#ffffff', label: s.colorWhite },
];

const HINTS: Record<StageTool, string> = {
  select: s.hintSelect,
  redact: s.hintRedact,
  box: s.hintBox,
  arrow: s.hintArrow,
  badge: s.hintBadge,
};

type Picture = {
  /** Counts the pictures opened, so two of the same name and size are still told apart. */
  id: number;
  bitmap: ImageBitmap;
  name: string;
  sample: boolean;
  /** What the limits in meta.ts say about a file that is taken but large. */
  warning: string | null;
};

export default function ScreenshotStudio() {
  const format = useWritableFormat(allFields, 'format', TYPE_OF, PREFERRED);
  // A moment on a first visit, while the browser is asked which formats it writes.
  if (!format.fields) return null;
  return (
    <div className="flex flex-col gap-4">
      <WritableFormatNotice format={format} />
      <Studio fields={format.fields} />
    </div>
  );
}

function Studio({ fields }: { fields: typeof allFields }) {
  const { values, set } = useFieldValues(fields);
  const { checkFile, warnFile } = useInputLimits();
  const runtime = useToolRuntime();
  const [picture, setPicture] = useState<Picture | null>(null);
  const [history, setHistory] = useState<History>(NO_MARKS);
  const [selected, setSelected] = useState<number | null>(null);
  const [tool, setTool] = useState<StageTool>('select');
  const [focusOn, setFocusOn] = useState<{ id: number } | null>(null);
  const [kit, setKit] = useState<Kit | null>(readyKit);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [said, setSaid] = useState('');
  const loadAbort = useRef<AbortController | null>(null);
  const opened = useRef(0);
  const toolbar = useRef<HTMLDivElement>(null);

  useEffect(() => () => picture?.bitmap.close(), [picture]);

  /** Fetches the annotation code once. Asked for at the first sign that it will be wanted. */
  async function wantKit(): Promise<Kit | null> {
    if (kit) return kit;
    try {
      const ready = await loadKit();
      setKit(ready);
      return ready;
    } catch (caught) {
      setError(caught);
      return null;
    }
  }

  /** Takes what `make` decodes, unless another picture was asked for meanwhile. */
  async function take(
    make: (signal: AbortSignal) => Promise<Omit<Picture, 'id'>>,
    controller: AbortController,
  ) {
    try {
      const made = await make(controller.signal);
      if (controller.signal.aborted) {
        made.bitmap.close();
        return;
      }
      try {
        checkSource(made.bitmap);
      } catch (refusal) {
        made.bitmap.close();
        throw refusal;
      }
      opened.current += 1;
      setPicture({ ...made, id: opened.current });
      // Marks are measured in the old picture's pixels: they do not carry over.
      setHistory(NO_MARKS);
      setSelected(null);
      setSaid('');
    } catch (caught) {
      if (!controller.signal.aborted && !isAbortError(caught)) setError(caught);
    } finally {
      if (loadAbort.current === controller) {
        loadAbort.current = null;
        setLoading(false);
      }
    }
  }

  /** Opens a picture in place of the one on the stage, which stays until the new one is ready. */
  function load(make: (signal: AbortSignal) => Promise<Omit<Picture, 'id'>>) {
    loadAbort.current?.abort();
    const controller = new AbortController();
    loadAbort.current = controller;
    setLoading(true);
    setError(null);
    void take(make, controller);
  }

  function open(file: File | undefined) {
    if (!file) return;
    // Decided from the size alone: a file over the tool's limit is never decoded.
    const refusal = checkFile(file);
    if (refusal) {
      setError(refusal);
      return;
    }
    // A screenshot of the person's own is on its way: the bar that will hold the result is
    // fetched now.
    preloadResultBar();
    load(async (signal) => ({
      bitmap: await decodeBitmap(file, { signal }),
      name: file.name,
      sample: false,
      warning: warnFile(file),
    }));
  }

  async function makeSample(): Promise<Omit<Picture, 'id'>> {
    const { drawSample, SAMPLE_SIZE } = await import('./sample');
    const canvas = document.createElement('canvas');
    canvas.width = SAMPLE_SIZE.width;
    canvas.height = SAMPLE_SIZE.height;
    try {
      const context = canvas.getContext('2d');
      if (!context) throw new ToolError(s.noDrawing);
      drawSample(context);
      const bitmap = await createImageBitmap(canvas);
      return { bitmap, name: s.sampleName, sample: true, warning: null };
    } finally {
      releaseCanvas(canvas);
    }
  }

  // The studio opens with the sample in it, so there is something to style at once. It starts
  // out waiting (`loading` begins true), so nothing is set here before the sample is drawn.
  const begin = useEffectEvent(() => {
    if (loadAbort.current) return;
    const controller = new AbortController();
    loadAbort.current = controller;
    void take(makeSample, controller);
  });
  useEffect(() => {
    begin();
    return () => {
      loadAbort.current?.abort();
      loadAbort.current = null;
    };
  }, []);

  const marks = history.present;
  const width = picture?.bitmap.width ?? 1;
  const height = picture?.bitmap.height ?? 1;
  const { aspect, padding, radius, shadow, inset, bar } = values;
  const layout = useMemo(
    () => layoutStudio({ width, height }, { aspect, padding, radius, shadow, inset, bar }),
    [width, height, aspect, padding, radius, shadow, inset, bar],
  );
  const metrics = useMemo(() => metricsOf({ width, height }), [width, height]);
  const { background, preset, solid, from, to, angle } = values;
  const backdrop = useMemo(
    () => backdropOf({ background, preset, solid, from, to, angle }),
    [background, preset, solid, from, to, angle],
  );

  // The result bar makes the file ahead of a tap on a phone. Not while a drag is under way.
  const key = picture ? [picture.id, JSON.stringify(values), JSON.stringify(marks)].join(' ') : '';
  const settled = useDebouncedValue(key, 250);

  const dropzone = (
    <Dropzone
      accept={runtime?.files?.accept ?? ['image/*']}
      multiple={false}
      compact
      title={s.dropTitle}
      onFiles={([file]) => open(file)}
    />
  );

  if (!picture) {
    return (
      <ToolLayout>
        {dropzone}
        {error ? <ErrorNotice error={error} /> : null}
        <div
          role="status"
          className="flex min-h-72 items-center justify-center gap-2 rounded-lg border border-line bg-surface text-sm text-ink-soft shadow-lift"
        >
          {loading ? (
            <>
              <Spinner />
              {s.drawingSample}
            </>
          ) : null}
        </div>
      </ToolLayout>
    );
  }

  const { bitmap } = picture;
  const type = TYPE_OF[values.format];
  const plan = planExport(layout.canvas, Number(values.scale), maxCanvasPixels());
  const filename = studioName(picture.name, type);
  const dimensions = s.dimensions(formatNumber(plan.width, 0), formatNumber(plan.height, 0));
  const chosen = marks.find((mark) => mark.id === selected) ?? null;
  const hiding = chosen ? chosen.kind === 'redact' : tool === 'redact';
  const barStyle: BarStyle = layout.bar ? (values.bar as BarStyle) : 'none';

  function change(next: Marks, how: 'record' | 'amend') {
    setHistory((current) => (how === 'record' ? record(current, next) : amend(current, next)));
  }

  /** Chosen without a pointer, there is nothing to drag with: one is placed, ready to be moved. */
  function placeCentred(ready: Kit, kind: MarkKind) {
    const mark = ready.centredMark(kind, marks, bitmap, metrics, values.color);
    const after = ready.putMark(marks, mark);
    change(after, 'record');
    setSelected(mark.id);
    setFocusOn({ id: mark.id });
    setSaid(s.added(ready.markName(mark, after)));
  }

  function chooseTool(next: StageTool, fromKeyboard: boolean) {
    setTool(next);
    if (next === 'select') return;
    if (!fromKeyboard) {
      void wantKit();
    } else if (kit) {
      placeCentred(kit, next);
    } else {
      void wantKit().then((ready) => ready && placeCentred(ready, next));
    }
  }

  function remove(id: number, fromKeyboard: boolean) {
    const mark = marks.find((other) => other.id === id);
    if (!mark || !kit) return;
    change(kit.removeMark(marks, id), 'record');
    setSelected(null);
    setSaid(s.removed(kit.markName(mark, marks)));
    // The mark that held the focus is gone: the focus goes to the tool in use, not to nowhere.
    if (fromKeyboard) {
      toolbar.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
    }
  }

  function paint(color: string) {
    set('color', color);
    if (kit && chosen && chosen.kind !== 'redact' && chosen.color !== color) {
      change(kit.putMark(marks, kit.recolorMark(chosen, color)), 'record');
    }
  }

  /** The picture as a file, drawn from the screenshot's own pixels by the code the stage uses. */
  async function makeFile(): Promise<Blob> {
    const canvas = document.createElement('canvas');
    canvas.width = plan.width;
    canvas.height = plan.height;
    try {
      const context = canvas.getContext('2d');
      if (!context) throw new ToolError(s.noDrawing);
      drawStudio(
        context,
        {
          layout,
          backdrop,
          bar: barStyle,
          redact: values.redact,
          marks,
          metrics,
          screen: { image: bitmap, width: bitmap.width, height: bitmap.height },
          flatten: flattenColor(type, backdrop),
        },
        plan.scaleX,
        plan.scaleY,
        kit?.painter ?? null,
      );
      const { encodeCanvas } = await import('@/engines/image-canvas');
      return await encodeCanvas(canvas, { type, quality: values.quality });
    } finally {
      releaseCanvas(canvas);
    }
  }

  /** The plain way out while the result bar's code is still on its way. */
  async function saveNow() {
    try {
      downloadBlob(await makeFile(), filename);
    } catch (caught) {
      setError(caught);
    }
  }

  const headline = s.ready;
  const formatLabel =
    allFields.format.options.find((option) => option.value === values.format)?.label ??
    values.format;
  const detail = s.readyDetail(dimensions, formatLabel);

  return (
    <ToolLayout className="md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,19rem)] md:items-start lg:grid-cols-[minmax(0,1fr)_minmax(0,21rem)]">
      <div className="flex min-w-0 flex-col gap-4">
        {dropzone}
        {error ? <ErrorNotice error={error} /> : null}
        {/* A pasted or dropped picture is on its way in; the one on the stage stays until it is. */}
        {loading ? (
          <p role="status" className="flex items-center gap-2 text-sm text-ink-soft">
            <Spinner />
            {s.opening}
          </p>
        ) : null}
        {picture.warning ? (
          <Notice tone="warn" role="status" title={s.warningTitle}>
            {picture.warning}
          </Notice>
        ) : null}

        {/* The first pointer, touch or focus to reach the studio is the sign to fetch what
            annotating needs, ahead of the press that will use it. */}
        <div
          className="flex min-w-0 flex-col"
          onPointerEnter={() => void wantKit()}
          onFocus={() => void wantKit()}
        >
          <Pane
            title={s.studio}
            flush
            actions={
              picture.sample ? null : (
                <IconButton
                  label={s.backToSample}
                  caption={s.backToSampleWord}
                  icon={<ImageIcon aria-hidden="true" />}
                  onClick={() => load(makeSample)}
                />
              )
            }
            footer={
              <>
                {picture.sample ? (
                  <span className="min-w-0">{s.sampleNote}</span>
                ) : (
                  <span className="min-w-0 truncate">
                    {s.sourceFooter(
                      picture.name,
                      formatNumber(bitmap.width, 0),
                      formatNumber(bitmap.height, 0),
                    )}
                  </span>
                )}
                <span data-studio-count="">{s.marksCount(marks.length)}</span>
              </>
            }
          >
            <div
              ref={toolbar}
              className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-2 py-1.5"
            >
              <div role="group" aria-label={s.tools} className="flex flex-wrap items-center gap-1">
                {TOOLS.map((item) => {
                  const active = item.id === tool;
                  return (
                    <IconButton
                      key={item.id}
                      label={item.label}
                      caption={item.word}
                      icon={item.icon}
                      aria-pressed={active}
                      data-studio-tool={item.id}
                      className={cx(
                        'border border-transparent',
                        // The tool in use is boxed as well as tinted: not told by color alone.
                        active && 'border-accent-line! bg-accent-soft! text-accent-text!',
                      )}
                      // A click that no pointer made has `detail` 0: Enter, Space, a switch.
                      onClick={(event) => chooseTool(item.id, event.detail === 0)}
                    />
                  );
                })}
              </div>
              <div role="group" aria-label={s.actions} className="ml-auto flex items-center gap-1">
                <IconButton
                  label={s.undo}
                  icon={<Undo2 aria-hidden="true" />}
                  disabled={!canUndo(history)}
                  onClick={() => {
                    setHistory(undo);
                    setSaid(s.undone);
                  }}
                />
                <IconButton
                  label={s.remove}
                  icon={<Trash2 aria-hidden="true" />}
                  disabled={!chosen}
                  onClick={() => chosen && remove(chosen.id, false)}
                />
                <IconButton
                  label={s.clear}
                  icon={<Eraser aria-hidden="true" />}
                  disabled={marks.length === 0}
                  onClick={() => {
                    change([], 'record');
                    setSelected(null);
                    setSaid(s.cleared);
                  }}
                />
              </div>
            </div>

            <Stage
              bitmap={bitmap}
              name={picture.name}
              layout={layout}
              backdrop={backdrop}
              bar={barStyle}
              redact={values.redact}
              marks={marks}
              metrics={metrics}
              painter={kit?.painter ?? null}
              onError={setError}
            >
              {kit ? (
                <kit.Annotator
                  bounds={bitmap}
                  layout={layout}
                  marks={marks}
                  metrics={metrics}
                  selected={selected}
                  tool={tool}
                  color={values.color}
                  focusOn={focusOn}
                  onMarks={change}
                  onSelect={setSelected}
                  onRemove={(id) => remove(id, true)}
                  onAnnounce={setSaid}
                />
              ) : null}
            </Stage>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line px-3 py-2.5">
              {hiding ? (
                <Segmented
                  label={s.redactStyle}
                  value={values.redact}
                  options={fields.redact.options}
                  onChange={(value) => set('redact', value)}
                />
              ) : (
                <div role="group" aria-label={s.markColor} className="flex items-center gap-0.5">
                  {MARK_COLORS.map((option) => {
                    const active = option.value === values.color;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        aria-label={option.label}
                        title={option.label}
                        aria-pressed={active}
                        onClick={() => paint(option.value)}
                        className="flex size-8 press-small items-center justify-center rounded-full max-sm:size-11 pointer-coarse:size-11"
                      >
                        <span
                          className={cx(
                            'flex size-6 items-center justify-center rounded-full border border-field',
                            active && 'ring-2 ring-accent ring-offset-2 ring-offset-surface',
                          )}
                          style={{ background: option.value, color: inkOn(option.value) }}
                        >
                          {active ? <Check aria-hidden="true" className="size-3.5" /> : null}
                        </span>
                      </button>
                    );
                  })}
                  {/* The label is what a finger lands on; the swatch in it stays the size of the rest. */}
                  <label className="flex size-8 cursor-pointer items-center justify-center max-sm:size-11 pointer-coarse:size-11">
                    <input
                      type="color"
                      value={values.color}
                      aria-label={s.customColor}
                      title={s.customColor}
                      onChange={(event) => paint(event.target.value.toLowerCase())}
                      className="size-7 cursor-pointer rounded-md border border-field bg-surface p-0.5"
                    />
                  </label>
                </div>
              )}
              <p className="min-w-0 flex-1 basis-48 text-xs text-ink-faint">
                {tool === 'select' && marks.length === 0 ? s.hintSelectEmpty : HINTS[tool]}
              </p>
            </div>
          </Pane>
        </div>

        {plan.asked ? (
          <Notice tone="warn" role="status">
            {s.reducedNote(
              formatNumber(plan.asked.width, 0),
              formatNumber(plan.asked.height, 0),
              formatNumber(plan.width, 0),
              formatNumber(plan.height, 0),
            )}
          </Notice>
        ) : null}

        <LazyResultBar
          status="done"
          label={s.resultLabel}
          headline={headline}
          detail={detail}
          image={{ filename, blob: makeFile, version: settled }}
          next={runtime?.next}
          // The sample is on the stage on arrival: it has this until the bar's code is fetched.
          fallback={
            <StandingResult headline={headline} detail={detail} name={filename}>
              <Button
                variant="primary"
                size="lg"
                icon={<Download aria-hidden="true" />}
                aria-label={s.saveNamed(filename)}
                onClick={saveNow}
              >
                {s.save}
              </Button>
            </StandingResult>
          }
        />
      </div>

      <Controls
        fields={fields}
        values={values}
        set={set}
        dimensions={dimensions}
        lossy={values.format !== 'png'}
      />

      <p role="status" className="sr-only">
        {said}
      </p>
    </ToolLayout>
  );
}
