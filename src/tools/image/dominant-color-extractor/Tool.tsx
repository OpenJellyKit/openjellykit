'use client';

import { Palette } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Quantized } from '@/engines/color-quantize';
import { decodeImage, releaseCanvas, renderToCanvas } from '@/engines/image-canvas';
import { context2d } from '@/lib/files';
import { createWorkerClient, transfer } from '@/lib/worker';
import {
  Card,
  CopyButton,
  DownloadButton,
  Dropzone,
  EmptyState,
  ErrorNotice,
  FieldsForm,
  Notice,
  Pane,
  ProgressBar,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useLiveResult,
  useObjectUrl,
  useToolRuntime,
} from '@/ui';
import { analysisSize, exportFile, exportPalette, percent, sortSwatches } from './logic';
import { fields } from './options';
import type { QuantizeWorkerApi } from './quantize.worker';
import { s } from './strings';

/*
 * A custom layout: the result is a set of color swatches, which a Readout cannot show, beside the
 * picture and an export block. Only the color count and method trigger a new analysis; order,
 * format and name are applied to the last result at once.
 */

const worker = createWorkerClient<QuantizeWorkerApi>(
  () => new Worker(new URL('./quantize.worker.ts', import.meta.url), { type: 'module' }),
);

async function analyze(
  file: File,
  count: number,
  method: 'kmeans' | 'median-cut',
  signal: AbortSignal,
): Promise<Quantized> {
  // The colours are read from a small copy, so a phone's reduced decode of a large photo is enough.
  const image = await decodeImage(file, { signal, allowReduced: true });
  let pixels: Uint8ClampedArray;
  try {
    const size = analysisSize(image.width, image.height);
    // Nearest-neighbour sampling keeps real pixel colors instead of blends of neighbours.
    const canvas = renderToCanvas(image.bitmap, { ...size, fit: 'stretch', smoothing: false });
    pixels = context2d(canvas).getImageData(0, 0, size.width, size.height).data;
    releaseCanvas(canvas);
  } finally {
    image.close();
  }
  signal.throwIfAborted();
  return worker.run(
    (api) => api.quantize(transfer(pixels, [pixels.buffer]), { count, method }),
    signal,
  );
}

export default function DominantColorExtractor() {
  const { values, set } = useFieldValues(fields);
  const { checkFile, warnFile } = useInputLimits();
  const runtime = useToolRuntime();
  const [file, setFile] = useState<File | null>(null);
  const [refusal, setRefusal] = useState<unknown>(null);
  const preview = useObjectUrl(file);

  const job = useMemo(
    () => (file ? { file, count: values.count, method: values.method } : null),
    [file, values.count, values.method],
  );
  const { outcome, pending } = useLiveResult(
    job,
    (current, signal) =>
      current ? analyze(current.file, current.count, current.method, signal) : null,
    60,
  );

  function take(files: File[]) {
    const next = files[0];
    if (!next) return;
    const tooLarge = checkFile(next);
    setRefusal(tooLarge);
    if (!tooLarge) setFile(next);
  }

  const result = file && outcome?.ok ? outcome.value : null;
  const colors = useMemo(
    () => (result ? sortSwatches(result.colors, values.order) : []),
    [result, values.order],
  );
  const exported = colors.length ? exportPalette(colors, values.format, values.name) : '';
  const target = exportFile(values.format, values.name);
  const warning = file ? warnFile(file) : null;

  return (
    <ToolLayout>
      <Card className="py-3">
        <FieldsForm fields={fields} values={values} onChange={set} layout="grid" />
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Pane title={s.image}>
          {file && preview ? (
            <div className="space-y-3">
              <img
                src={preview}
                alt={s.previewAlt(file.name)}
                className="mx-auto max-h-80 w-auto max-w-full rounded-md object-contain"
              />
              <Dropzone
                compact
                accept={runtime?.files?.accept}
                multiple={false}
                onFiles={take}
                title={s.chooseAnother}
              />
            </div>
          ) : (
            <Dropzone
              accept={runtime?.files?.accept}
              multiple={false}
              onFiles={take}
              title={s.dropImage}
            />
          )}
          {refusal ? <ErrorNotice error={refusal} className="mt-3" /> : null}
          {warning ? (
            <Notice tone="warn" className="mt-3">
              {warning}
            </Notice>
          ) : null}
        </Pane>

        <Pane title={s.mainColors}>
          {file && pending ? <ProgressBar label={s.analyzing} className="mb-4" /> : null}
          {file && outcome && !outcome.ok ? (
            <ErrorNotice error={outcome.error} />
          ) : result ? (
            <div className="space-y-4">
              <p role="status" className="text-sm text-ink-soft">
                {s.found(result.colors.length, result.sampled)}
                {result.colors.length < values.count ? ` ${s.fewer(values.count)}` : null}
              </p>
              <div
                role="img"
                aria-label={s.proportionsAlt(
                  colors.map((c) => s.shareOf(c.hex, percent(c.share))).join(', '),
                )}
                className="flex h-8 w-full overflow-hidden rounded-md border border-line"
              >
                {colors.map((color) => (
                  <div
                    key={color.hex}
                    style={{ background: color.hex, flexGrow: color.share, flexBasis: 0 }}
                  />
                ))}
              </div>
              <ul className="divide-y divide-line">
                {colors.map((color) => (
                  <li key={color.hex} className="flex items-center gap-3 py-2">
                    <span
                      aria-hidden="true"
                      className="h-10 w-10 shrink-0 rounded-md border border-line"
                      style={{ background: color.hex }}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block font-mono text-sm text-ink">{color.hex}</span>
                      <span className="block font-mono text-xs text-ink-soft">
                        {s.rgb(color.r, color.g, color.b)}
                      </span>
                    </span>
                    <span className="text-sm text-ink-soft tabular-nums">
                      {s.share(percent(color.share))}
                    </span>
                    <CopyButton text={color.hex} what={s.copyHex(color.hex)} />
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <EmptyState icon={<Palette aria-hidden="true" />} title={s.noImageYet}>
              {s.noImageHint}
            </EmptyState>
          )}
        </Pane>
      </div>

      {exported ? (
        <Pane
          title={s.export}
          actions={
            <div className="flex items-center gap-1">
              <CopyButton text={exported} what={s.copyExport} />
              <DownloadButton
                filename={target.filename}
                content={exported}
                type={target.mime}
                label={s.download}
              />
            </div>
          }
        >
          <pre className="max-h-80 overflow-auto rounded-md bg-sunken p-3 font-mono text-sm text-ink">
            <code>{exported}</code>
          </pre>
        </Pane>
      ) : null}
    </ToolLayout>
  );
}
