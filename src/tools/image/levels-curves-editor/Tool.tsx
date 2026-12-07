'use client';

import { checkOutputSize, decodeBitmap, maxCanvasPixels } from '@/engines/image-canvas';
import { applyLutsInWorker } from '@/engines/image-tone';
import { EFFECT_MAX_PIXELS } from '@/engines/pixel-effects';
import { VisualShell } from '@/shells';
import { adjustmentLuts, CURVE_INPUTS, curvePath, GRAPH_SIZE, isNoChange, shownLut } from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

/** The source's own pixels, read once per image. */
const originals = new WeakMap<ImageBitmap, ImageData>();
/** The last adjusted frame, shown again at once while the next one is worked out. */
const latest = new WeakMap<ImageBitmap, ImageData>();
let generation = 0;

function originalPixels(
  context: CanvasRenderingContext2D,
  source: ImageBitmap,
  width: number,
  height: number,
): ImageData {
  const cached = originals.get(source);
  if (cached && cached.width === width && cached.height === height) return cached;
  context.drawImage(source, 0, 0, width, height);
  const data = context.getImageData(0, 0, width, height);
  originals.set(source, data);
  return data;
}

async function draw(
  context: CanvasRenderingContext2D,
  values: Options,
  {
    width,
    height,
    source,
    signal,
  }: { width: number; height: number; source: ImageBitmap | null; signal?: AbortSignal },
) {
  if (!source) return;
  checkOutputSize({ width, height }, Math.min(EFFECT_MAX_PIXELS, maxCanvasPixels()));
  const run = ++generation;
  const original = originalPixels(context, source, width, height);
  const luts = adjustmentLuts(values);
  if (isNoChange(luts)) {
    context.putImageData(original, 0, 0);
    latest.set(source, original);
    return;
  }
  const previous = latest.get(source);
  // The shell clears the canvas before drawing: keep the last frame up while the worker runs.
  context.putImageData(previous ?? original, 0, 0);
  const copy = new Uint8ClampedArray(original.data);
  const out = await applyLutsInWorker({ data: copy, width, height }, luts, signal);
  if (signal?.aborted || run !== generation) return;
  const frame = new ImageData(out.data, width, height);
  context.putImageData(frame, 0, 0);
  latest.set(source, frame);
}

function CurveGraph({ values }: { values: Options }) {
  const lut = shownLut(values);
  const name = { rgb: s.rgb, red: s.red, green: s.green, blue: s.blue }[values.channel];
  const stroke = { rgb: 'currentColor', red: '#e5484d', green: '#30a46c', blue: '#3e63dd' }[
    values.channel
  ];
  return (
    <figure className="m-0 flex flex-col gap-2 rounded-lg border border-line bg-surface p-3">
      <figcaption className="text-sm font-medium text-ink">{s.curveTitle(name)}</figcaption>
      <svg
        role="img"
        aria-label={s.curveAlt(
          name,
          lut[CURVE_INPUTS[0]] ?? 0,
          lut[CURVE_INPUTS[1]] ?? 0,
          lut[CURVE_INPUTS[2]] ?? 0,
        )}
        viewBox={`-2 -2 ${GRAPH_SIZE + 4} ${GRAPH_SIZE + 4}`}
        className="aspect-square w-full max-w-64 rounded-md bg-sunken text-ink"
      >
        {[64, 128, 192].map((at) => (
          <g key={at} className="text-line-strong" stroke="currentColor" strokeWidth={0.75}>
            <line x1={at} y1={0} x2={at} y2={GRAPH_SIZE} />
            <line x1={0} y1={at} x2={GRAPH_SIZE} y2={at} />
          </g>
        ))}
        <line
          x1={0}
          y1={GRAPH_SIZE}
          x2={GRAPH_SIZE}
          y2={0}
          className="text-ink-faint"
          stroke="currentColor"
          strokeDasharray="4 4"
          strokeWidth={1}
        />
        <path d={curvePath(lut)} fill="none" stroke={stroke} strokeWidth={3} />
      </svg>
      <p className="text-xs text-ink-soft">{s.curveNote}</p>
    </figure>
  );
}

export default function LevelsCurvesEditor() {
  return (
    <VisualShell
      fields={fields}
      source={{ decode: decodeBitmap, title: s.chooseImage, hint: s.chooseHint }}
      canvas={{
        size: (_values, source) =>
          source ? { width: source.width, height: source.height } : { width: 1, height: 1 },
        draw,
        filename: 'adjusted',
        formats: ['png', 'jpeg', 'webp'],
        alt: (values) =>
          s.alt({ rgb: s.rgb, red: s.red, green: s.green, blue: s.blue }[values.channel]),
      }}
      footer={(values) => <CurveGraph values={values} />}
    />
  );
}
