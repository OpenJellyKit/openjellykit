'use client';

import {
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  Download,
  Eye,
  EyeOff,
  Plus,
  Redo2,
  Trash2,
  Undo2,
} from 'lucide-react';
import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { ToolError } from '@/lib/errors';
import type { FieldValue } from '@/lib/fields';
import {
  canvasToBlob,
  context2d,
  createCanvas,
  readBytes,
  releaseCanvas,
  type CanvasLike,
} from '@/lib/files';
import { downloadBlob } from '@/lib/download';
import {
  Badge,
  Button,
  ColorInput,
  Dropzone,
  ErrorNotice,
  FieldsForm,
  IconButton,
  Pane,
  Segmented,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import {
  activeLayer,
  addLayer,
  applyTool,
  checkDeclaredSize,
  checkImportSize,
  colorToHex,
  composite,
  createDrawing,
  EMPTY,
  exportScale,
  fromRgba,
  HEADER_BYTES,
  hexToColor,
  MAX_HISTORY,
  MAX_LAYERS,
  mergeDown,
  moveLayer,
  removeLayer,
  resizeDrawing,
  toggleLayer,
  toIndexed,
  toRgba,
  usedColors,
  withActivePixels,
  type Cell,
  type Drawing,
  type DrawTool,
} from './logic';
import { fields, type Options } from './options';
import { PALETTES, sampleDrawing } from './palettes';
import { PixelCanvas } from './PixelCanvas';
import { s } from './strings';

type Tool = DrawTool | 'picker';
type History = { past: Drawing[]; present: Drawing; future: Drawing[] };
type Stroke = { base: Int32Array; pixels: Int32Array; start: Cell; last: Cell; tool: DrawTool };

const sizeFields = { width: fields.width, height: fields.height };
const drawFields = { mirror: fields.mirror, grid: fields.grid };
const exportFields = { scale: fields.scale };

const TOOLS: readonly { value: Tool; label: string }[] = [
  { value: 'pencil', label: s.pencil },
  { value: 'eraser', label: s.eraser },
  { value: 'fill', label: s.fill },
  { value: 'picker', label: s.picker },
  { value: 'line', label: s.line },
  { value: 'rect', label: s.rect },
];
const PALETTE_CHOICES = [
  { value: 'basic', label: s.basic },
  { value: 'earth', label: s.earth },
  { value: 'greys', label: s.greys },
] as const;

const MOVES: Record<string, Cell> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

function Swatch({ hex, selected, onPick }: { hex: string; selected: boolean; onPick: () => void }) {
  return (
    <button
      type="button"
      aria-label={s.useColor(hex)}
      aria-pressed={selected}
      title={hex}
      onClick={onPick}
      className="size-8 rounded-sm border border-field outline-offset-2 focus-visible:outline-2 focus-visible:outline-accent aria-pressed:ring-2 aria-pressed:ring-accent aria-pressed:ring-offset-2 aria-pressed:ring-offset-surface"
      style={{ background: hex }}
    />
  );
}

async function decodeForImport(
  file: Blob,
): Promise<{ rgba: Uint8ClampedArray; width: number; height: number }> {
  checkDeclaredSize(await readBytes(file.slice(0, HEADER_BYTES)));
  let bitmap: ImageBitmap;
  try {
    try {
      // No colour management: pixel art should keep the exact values in the file.
      bitmap = await createImageBitmap(file, {
        premultiplyAlpha: 'none',
        colorSpaceConversion: 'none',
      });
    } catch {
      bitmap = await createImageBitmap(file);
    }
  } catch (cause) {
    throw new ToolError(s.unreadable, { cause });
  }
  let canvas: CanvasLike | null = null;
  try {
    checkImportSize(bitmap.width, bitmap.height);
    canvas = createCanvas(bitmap.width, bitmap.height);
    const context = context2d(canvas);
    context.drawImage(bitmap, 0, 0);
    const data = context.getImageData(0, 0, bitmap.width, bitmap.height).data;
    return { rgba: data, width: bitmap.width, height: bitmap.height };
  } finally {
    releaseCanvas(canvas);
    bitmap.close();
  }
}

export default function PixelArtEditor() {
  const { values, set, patch } = useFieldValues(fields);
  const { checkFile } = useInputLimits();
  const runtime = useToolRuntime();
  const helpId = useId();

  const [history, setHistory] = useState<History>(() => ({
    past: [],
    present: createDrawing(values.width, values.height),
    future: [],
  }));
  const [draft, setDraft] = useState<Drawing | null>(null);
  const [tool, setTool] = useState<Tool>('pencil');
  const [color, setColor] = useState('#d62839');
  const [cursor, setCursor] = useState<Cell>([0, 0]);
  const [focused, setFocused] = useState(false);
  const [anchor, setAnchor] = useState<Cell | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const stroke = useRef<Stroke | null>(null);
  // The option groups below each show a few of the fields; any change goes to the one state.
  const update = (key: keyof Options, value: FieldValue) =>
    patch({ [key]: value } as Partial<Options>);

  const present = history.present;
  const shown = draft ?? present;
  const flat = useMemo(() => composite(present), [present]);
  const inDrawing = useMemo(() => usedColors(flat).slice(0, 48).map(colorToHex), [flat]);
  const scale = exportScale(values.scale, present.width, present.height);
  const active = activeLayer(present);

  function commit(next: Drawing) {
    if (next === history.present) return;
    setHistory((h) => ({
      past: [...h.past, h.present].slice(-MAX_HISTORY),
      present: next,
      future: [],
    }));
  }

  function undo() {
    setHistory((h) => {
      const previous = h.past.at(-1);
      if (!previous) return h;
      return { past: h.past.slice(0, -1), present: previous, future: [h.present, ...h.future] };
    });
  }

  function redo() {
    setHistory((h) => {
      const [next, ...rest] = h.future;
      if (!next) return h;
      return { past: [...h.past, h.present], present: next, future: rest };
    });
  }

  function replaceDrawing(next: Drawing) {
    commit(next);
    patch({ width: next.width, height: next.height });
    setCursor([0, 0]);
    setAnchor(null);
  }

  function pick(cell: Cell) {
    const found = flat[cell[1] * present.width + cell[0]] ?? EMPTY;
    if (found !== EMPTY) setColor(colorToHex(found));
  }

  function currentColor(): number {
    try {
      return hexToColor(color);
    } catch {
      return 0;
    }
  }

  /** One complete action from the keyboard, or a tap: applied and committed at once. */
  function act(from: Cell, to: Cell, using: DrawTool) {
    const pixels = active.pixels.slice();
    applyTool(
      pixels,
      present.width,
      present.height,
      using,
      from,
      to,
      currentColor(),
      values.mirror,
    );
    if (!pixels.every((value, index) => value === active.pixels[index])) {
      commit(withActivePixels(present, pixels));
    }
  }

  function onDown(cell: Cell) {
    setError(null);
    setCursor(cell);
    if (tool === 'picker') {
      pick(cell);
      return;
    }
    const base = active.pixels;
    const pixels = base.slice();
    applyTool(
      pixels,
      present.width,
      present.height,
      tool,
      cell,
      cell,
      currentColor(),
      values.mirror,
    );
    stroke.current = { base, pixels, start: cell, last: cell, tool };
    setDraft(withActivePixels(present, pixels));
  }

  function onMove(cell: Cell) {
    const current = stroke.current;
    if (!current || current.tool === 'fill') return;
    if (cell[0] === current.last[0] && cell[1] === current.last[1]) return;
    if (current.tool === 'pencil' || current.tool === 'eraser') {
      applyTool(
        current.pixels,
        present.width,
        present.height,
        current.tool,
        current.last,
        cell,
        currentColor(),
        values.mirror,
      );
    } else {
      current.pixels = current.base.slice();
      applyTool(
        current.pixels,
        present.width,
        present.height,
        current.tool,
        current.start,
        cell,
        currentColor(),
        values.mirror,
      );
    }
    current.last = cell;
    setCursor(cell);
    setDraft(withActivePixels(present, current.pixels));
  }

  function onUp() {
    const current = stroke.current;
    if (!current) return;
    stroke.current = null;
    setDraft(null);
    if (!current.pixels.every((value, index) => value === current.base[index])) {
      commit(withActivePixels(present, current.pixels));
    }
  }

  function describeCell(cell: Cell) {
    const found = flat[cell[1] * present.width + cell[0]] ?? EMPTY;
    return s.cursorAt(cell[0] + 1, cell[1] + 1, found === EMPTY ? s.emptyCell : colorToHex(found));
  }

  function onKeyDown(event: KeyboardEvent<HTMLCanvasElement>) {
    const modifier = event.metaKey || event.ctrlKey;
    if (modifier && event.key.toLowerCase() === 'z') {
      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
      return;
    }
    if (modifier && event.key.toLowerCase() === 'y') {
      event.preventDefault();
      redo();
      return;
    }
    const move = MOVES[event.key];
    if (move) {
      event.preventDefault();
      const next: Cell = [
        Math.min(present.width - 1, Math.max(0, cursor[0] + move[0])),
        Math.min(present.height - 1, Math.max(0, cursor[1] + move[1])),
      ];
      setCursor(next);
      setAnnouncement(describeCell(next));
      return;
    }
    if (event.key === 'Escape') {
      setAnchor(null);
      return;
    }
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    if (tool === 'picker') {
      pick(cursor);
      return;
    }
    if (tool === 'line' || tool === 'rect') {
      if (!anchor) {
        setAnchor(cursor);
        setAnnouncement(s.anchorSet);
        return;
      }
      act(anchor, cursor, tool);
      setAnchor(null);
      return;
    }
    act(cursor, cursor, tool);
  }

  async function run(task: () => Promise<void>) {
    setError(null);
    setBusy(true);
    try {
      await task();
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }

  const downloadPng = () =>
    run(async () => {
      const rgba = toRgba(flat, present.width, present.height, scale);
      const canvas = createCanvas(present.width * scale, present.height * scale);
      try {
        const context = context2d(canvas);
        context.putImageData(
          new ImageData(rgba, present.width * scale, present.height * scale),
          0,
          0,
        );
        downloadBlob(await canvasToBlob(canvas, 'image/png'), 'pixel-art.png');
      } finally {
        releaseCanvas(canvas);
      }
    });

  const downloadGif = () =>
    run(async () => {
      const image = toIndexed(flat, present.width, present.height, scale);
      const { encodeIndexedGif } = await import('@/engines/gif-encode');
      const bytes = await encodeIndexedGif(image);
      downloadBlob(new Blob([bytes.slice()], { type: 'image/gif' }), 'pixel-art.gif');
    });

  const openFile = (files: File[]) =>
    run(async () => {
      const file = files[0];
      if (!file) return;
      const refusal = checkFile(file);
      if (refusal) throw refusal;
      const { rgba, width, height } = await decodeForImport(file);
      replaceDrawing({
        width,
        height,
        layers: [{ id: 1, visible: true, pixels: fromRgba(rgba, width, height) }],
        active: 0,
      });
    });

  const layersTopFirst = present.layers.map((layer, index) => ({ layer, index })).reverse();
  const palette = PALETTES[values.palette];

  return (
    <ToolLayout>
      {error ? <ErrorNotice error={error} /> : null}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Pane
          title={s.drawingTitle}
          actions={
            <>
              <IconButton
                label={s.undo}
                icon={<Undo2 aria-hidden="true" className="size-4" />}
                onClick={undo}
                disabled={history.past.length === 0}
              />
              <IconButton
                label={s.redo}
                icon={<Redo2 aria-hidden="true" className="size-4" />}
                onClick={redo}
                disabled={history.future.length === 0}
              />
            </>
          }
        >
          <div className="flex flex-col gap-4">
            <Segmented
              label={s.tool}
              value={tool}
              onChange={(next) => {
                setTool(next);
                setAnchor(null);
              }}
              options={TOOLS}
            />
            <PixelCanvas
              drawing={shown}
              grid={values.grid}
              cursor={focused ? cursor : null}
              anchor={anchor}
              describedBy={helpId}
              onDown={onDown}
              onMove={onMove}
              onUp={onUp}
              onKeyDown={onKeyDown}
              onFocusChange={setFocused}
            />
            <p id={helpId} className="text-sm text-ink-soft">
              {s.canvasHelp}
            </p>
            <p aria-live="polite" className="sr-only">
              {focused ? announcement : ''}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                onClick={() =>
                  commit(
                    withActivePixels(present, new Int32Array(active.pixels.length).fill(EMPTY)),
                  )
                }
              >
                {s.clearLayer}
              </Button>
              <Button
                size="sm"
                onClick={() => replaceDrawing(createDrawing(values.width, values.height))}
              >
                {s.newDrawing}
              </Button>
              <Button size="sm" onClick={() => replaceDrawing(sampleDrawing())}>
                {s.loadSample}
              </Button>
            </div>
          </div>
        </Pane>

        <div className="flex flex-col gap-4">
          <Pane title={s.color}>
            <div className="flex flex-col gap-3">
              <ColorInput label={s.color} value={color} onChange={setColor} />
              <Segmented
                label={s.palette}
                value={values.palette}
                onChange={(next) => set('palette', next)}
                options={PALETTE_CHOICES}
              />
              <div role="group" aria-label={s.swatches} className="flex flex-wrap gap-2">
                {palette.map((hex) => (
                  <Swatch
                    key={hex}
                    hex={hex}
                    selected={hex === color.toLowerCase()}
                    onPick={() => setColor(hex)}
                  />
                ))}
              </div>
              {inDrawing.length > 0 ? (
                <div role="group" aria-label={s.inDrawing} className="flex flex-col gap-2">
                  <p className="label-caps text-ink-soft">{s.inDrawing}</p>
                  <div className="flex flex-wrap gap-2">
                    {inDrawing.map((hex) => (
                      <Swatch
                        key={hex}
                        hex={hex}
                        selected={hex === color.toLowerCase()}
                        onPick={() => setColor(hex)}
                      />
                    ))}
                  </div>
                </div>
              ) : null}
              <FieldsForm fields={drawFields} values={values} onChange={update} />
            </div>
          </Pane>

          <Pane title={s.layersTitle}>
            <div className="flex flex-col gap-3">
              <ul className="flex flex-col gap-1">
                {layersTopFirst.map(({ layer, index }) => {
                  const name = s.layerName(layer.id);
                  return (
                    <li key={layer.id} className="flex items-center gap-2">
                      <Button
                        size="sm"
                        variant={index === present.active ? 'primary' : 'ghost'}
                        aria-pressed={index === present.active}
                        className="flex-1 justify-start"
                        onClick={() =>
                          setHistory((h) => ({ ...h, present: { ...h.present, active: index } }))
                        }
                      >
                        {name}
                        {layer.visible ? null : <Badge>{s.hiddenBadge}</Badge>}
                      </Button>
                      <IconButton
                        label={layer.visible ? s.hideLayer(name) : s.showLayer(name)}
                        icon={
                          layer.visible ? (
                            <Eye aria-hidden="true" className="size-4" />
                          ) : (
                            <EyeOff aria-hidden="true" className="size-4" />
                          )
                        }
                        onClick={() => commit(toggleLayer(present, index))}
                      />
                    </li>
                  );
                })}
              </ul>
              <div className="flex flex-wrap gap-1">
                <IconButton
                  label={s.addLayer}
                  icon={<Plus aria-hidden="true" className="size-4" />}
                  disabled={present.layers.length >= MAX_LAYERS}
                  onClick={() => run(async () => commit(addLayer(present)))}
                />
                <IconButton
                  label={s.removeLayer}
                  icon={<Trash2 aria-hidden="true" className="size-4" />}
                  disabled={present.layers.length <= 1}
                  onClick={() => commit(removeLayer(present))}
                />
                <IconButton
                  label={s.layerUp}
                  icon={<ArrowUp aria-hidden="true" className="size-4" />}
                  disabled={present.active >= present.layers.length - 1}
                  onClick={() => commit(moveLayer(present, 1))}
                />
                <IconButton
                  label={s.layerDown}
                  icon={<ArrowDown aria-hidden="true" className="size-4" />}
                  disabled={present.active === 0}
                  onClick={() => commit(moveLayer(present, -1))}
                />
                <IconButton
                  label={s.mergeDown}
                  icon={<ArrowDownToLine aria-hidden="true" className="size-4" />}
                  disabled={present.active === 0}
                  onClick={() => commit(mergeDown(present))}
                />
              </div>
            </div>
          </Pane>

          <Pane title={s.canvasTitle}>
            <div className="flex flex-col gap-3">
              <FieldsForm fields={sizeFields} values={values} onChange={update} layout="grid" />
              <p className="text-sm text-ink-soft">{s.resizeHelp}</p>
              <Button
                size="sm"
                disabled={values.width === present.width && values.height === present.height}
                onClick={() => commit(resizeDrawing(present, values.width, values.height))}
              >
                {s.applySize}
              </Button>
              <Dropzone
                compact
                multiple={false}
                accept={runtime?.files?.accept ?? ['image/png', 'image/gif']}
                title={s.openImage}
                hint={s.openHint}
                onFiles={openFile}
              />
            </div>
          </Pane>

          <Pane
            title={s.exportTitle}
            footer={s.outputSize(present.width * scale, present.height * scale)}
          >
            <div className="flex flex-col gap-3">
              <FieldsForm fields={exportFields} values={values} onChange={update} />
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="primary"
                  icon={<Download aria-hidden="true" className="size-4" />}
                  disabled={busy}
                  onClick={() => void downloadPng()}
                >
                  {s.downloadPng}
                </Button>
                <Button
                  icon={<Download aria-hidden="true" className="size-4" />}
                  disabled={busy}
                  onClick={() => void downloadGif()}
                >
                  {s.downloadGif}
                </Button>
              </div>
            </div>
          </Pane>
        </div>
      </div>
    </ToolLayout>
  );
}
