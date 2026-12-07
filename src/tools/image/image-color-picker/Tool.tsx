'use client';

import { ImageUp, Pipette, X } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { readPixels, type Pixels } from '@/engines/pixel-effects';
import { isAbortError } from '@/lib/errors';
import { releaseCanvas } from '@/lib/files';
import {
  Button,
  Dropzone,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  IconButton,
  Pane,
  Readout,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import {
  LOUPE_SPAN,
  loupeCells,
  makeSample,
  moveBy,
  pickReadout,
  pointToPixel,
  sampleColor,
  toHex,
  type Point,
} from './logic';
import { fields } from './options';
import { s } from './strings';

const CELL = 14;
const LOUPE_SIZE = LOUPE_SPAN * CELL;

type Picture = { pixels: Pixels; name: string };

export default function ImageColorPicker() {
  const { values, set } = useFieldValues(fields);
  const { checkFile } = useInputLimits();
  const runtime = useToolRuntime();
  const [picture, setPicture] = useState<Picture | null>(null);
  const [point, setPoint] = useState<Point | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const loupeRef = useRef<HTMLCanvasElement>(null);
  const dragging = useRef(false);
  const openAbort = useRef<AbortController | null>(null);

  useEffect(
    () => () => {
      openAbort.current?.abort();
      openAbort.current = null;
    },
    [],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !picture) return;
    const { pixels } = picture;
    canvas.width = pixels.width;
    canvas.height = pixels.height;
    canvas
      .getContext('2d')
      ?.putImageData(new ImageData(pixels.data, pixels.width, pixels.height), 0, 0);
    return () => releaseCanvas(canvas);
  }, [picture]);

  useEffect(() => {
    const loupe = loupeRef.current;
    const context = loupe?.getContext('2d');
    if (!loupe || !context || !picture || !point) return;
    context.clearRect(0, 0, LOUPE_SIZE, LOUPE_SIZE);
    loupeCells(picture.pixels, point.x, point.y).forEach((cell, index) => {
      if (!cell) return;
      context.fillStyle = `rgba(${cell.r}, ${cell.g}, ${cell.b}, ${cell.a / 255})`;
      context.fillRect(
        (index % LOUPE_SPAN) * CELL,
        Math.floor(index / LOUPE_SPAN) * CELL,
        CELL,
        CELL,
      );
    });
    const middle = Math.floor(LOUPE_SPAN / 2) * CELL;
    context.lineWidth = 2;
    context.strokeStyle = '#000000';
    context.strokeRect(middle - 1, middle - 1, CELL + 2, CELL + 2);
    context.strokeStyle = '#ffffff';
    context.strokeRect(middle + 1, middle + 1, CELL - 2, CELL - 2);
  }, [picture, point]);

  async function open(file: File | undefined) {
    if (!file) return;
    const refusal = checkFile(file);
    if (refusal) {
      setError(refusal);
      return;
    }
    openAbort.current?.abort();
    const controller = new AbortController();
    openAbort.current = controller;
    setLoading(true);
    setError(null);
    try {
      const { pixels } = await readPixels(file, controller.signal);
      if (controller.signal.aborted) return;
      setPicture({ pixels, name: file.name });
      setPoint(null);
    } catch (caught) {
      if (!controller.signal.aborted && !isAbortError(caught)) setError(caught);
    } finally {
      if (openAbort.current === controller) {
        openAbort.current = null;
        setLoading(false);
      }
    }
  }

  function loadSample() {
    openAbort.current?.abort();
    openAbort.current = null;
    setLoading(false);
    setError(null);
    setPicture({ pixels: makeSample(), name: s.sampleName });
    setPoint(null);
  }

  function pickAt(event: PointerEvent<HTMLCanvasElement>) {
    if (!picture) return;
    const box = event.currentTarget.getBoundingClientRect();
    setPoint(pointToPixel(event.clientX - box.left, event.clientY - box.top, box, picture.pixels));
  }

  function onKeyDown(event: KeyboardEvent<HTMLCanvasElement>) {
    if (!picture) return;
    const step = event.shiftKey ? 10 : 1;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    const from = point ?? {
      x: Math.floor(picture.pixels.width / 2),
      y: Math.floor(picture.pixels.height / 2),
    };
    setPoint(point ? moveBy(from, move[0], move[1], picture.pixels) : from);
  }

  const color =
    picture && point ? sampleColor(picture.pixels, point.x, point.y, Number(values.sample)) : null;

  return (
    <ToolLayout className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,20rem)] lg:items-start">
      <div className="flex min-w-0 flex-col gap-4">
        {picture ? (
          <Pane
            title={s.picture}
            flush
            actions={
              <IconButton
                label={s.removeImage}
                icon={<X aria-hidden="true" />}
                onClick={() => {
                  setPicture(null);
                  setPoint(null);
                }}
              />
            }
            footer={
              <span className="truncate">
                {s.footer(picture.name, picture.pixels.width, picture.pixels.height)}
              </span>
            }
          >
            <div className="checker flex items-center justify-center p-3">
              <div className="relative inline-block max-w-full">
                <canvas
                  ref={canvasRef}
                  tabIndex={0}
                  role="application"
                  aria-label={s.pictureLabel(picture.name)}
                  className="block h-auto max-h-[36rem] w-auto max-w-full cursor-crosshair touch-none"
                  onPointerDown={(event) => {
                    if (event.pointerType === 'mouse' && event.button !== 0) return;
                    dragging.current = true;
                    try {
                      event.currentTarget.setPointerCapture(event.pointerId);
                    } catch {
                      // A pointer the browser does not track cannot be captured; picking still works.
                    }
                    pickAt(event);
                  }}
                  onPointerMove={(event) => {
                    if (dragging.current) pickAt(event);
                  }}
                  onPointerUp={() => {
                    dragging.current = false;
                  }}
                  onPointerCancel={() => {
                    dragging.current = false;
                  }}
                  onLostPointerCapture={() => {
                    dragging.current = false;
                  }}
                  onKeyDown={onKeyDown}
                />
                {point ? (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#ffffff] shadow-[0_0_0_1px_#000000]"
                    style={{
                      left: `${((point.x + 0.5) / picture.pixels.width) * 100}%`,
                      top: `${((point.y + 0.5) / picture.pixels.height) * 100}%`,
                    }}
                  />
                ) : null}
              </div>
            </div>
          </Pane>
        ) : (
          <>
            <Dropzone
              accept={runtime?.files?.accept ?? ['image/*']}
              multiple={false}
              title={s.dropAnImage}
              onFiles={([file]) => void open(file)}
            />
            <EmptyState
              icon={<ImageUp aria-hidden="true" />}
              title={loading ? s.loading : s.noImageTitle}
              actions={
                <Button onClick={loadSample} disabled={loading}>
                  {s.useSample}
                </Button>
              }
            >
              {s.noImageHint}
            </EmptyState>
          </>
        )}
        {error ? <ErrorNotice error={error} /> : null}
      </div>

      <div className="flex min-w-0 flex-col gap-4">
        <Pane title={s.color}>
          <div className="flex flex-col gap-4">
            <FieldsForm fields={fields} values={values} onChange={set} layout="stack" />
            {color && point && picture ? (
              <>
                <div className="flex items-center gap-3">
                  <div className="checker size-20 shrink-0 overflow-hidden rounded-md border border-line">
                    <div
                      role="img"
                      aria-label={s.swatchLabel(toHex(color))}
                      className="size-full"
                      style={{
                        background: `rgba(${color.r}, ${color.g}, ${color.b}, ${color.a / 255})`,
                      }}
                    />
                  </div>
                  <div className="checker overflow-hidden rounded-md border border-line">
                    <canvas
                      ref={loupeRef}
                      width={LOUPE_SIZE}
                      height={LOUPE_SIZE}
                      role="img"
                      aria-label={s.loupeLabel(point.x, point.y)}
                      className="block size-[7.5rem] [image-rendering:pixelated]"
                    />
                  </div>
                </div>
                <Readout data={pickReadout(color, point)} />
              </>
            ) : (
              <EmptyState icon={<Pipette aria-hidden="true" />} title={s.emptyTitle}>
                {s.emptyHint}
              </EmptyState>
            )}
          </div>
        </Pane>
      </div>
    </ToolLayout>
  );
}
