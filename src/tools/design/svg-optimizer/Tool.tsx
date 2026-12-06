'use client';

import { useRef, useState } from 'react';
import { formatBytes } from '@/lib/format';
import { createWorkerClient } from '@/lib/worker';
import { TextTransformShell } from '@/shells';
import { Notice, Pane, useObjectUrl } from '@/ui';
import type { OptimizeWorkerApi } from './optimize.worker';
import { resultFromOutcome, savingsNotice, type OptimizeOutcome } from './logic';
import { fields } from './options';
import { s } from './strings';

const worker = createWorkerClient<OptimizeWorkerApi>(
  () => new Worker(new URL('./optimize.worker.ts', import.meta.url), { type: 'module' }),
);

type Preview = { before: Blob; after: Blob; noNamespace: boolean };

const SVG_TYPE = 'image/svg+xml';

function PreviewImage({ label, alt, blob }: { label: string; alt: string; blob: Blob }) {
  const url = useObjectUrl(blob);
  return (
    <figure className="flex min-w-0 flex-col gap-2">
      <figcaption className="text-sm text-ink-soft">
        {label} · <span className="font-mono tabular">{formatBytes(blob.size)}</span>
      </figcaption>
      <div className="checker flex h-56 items-center justify-center rounded-md border border-line p-2">
        {url ? <img src={url} alt={alt} className="max-h-full max-w-full object-contain" /> : null}
      </div>
    </figure>
  );
}

export default function SvgOptimizer() {
  const [preview, setPreview] = useState<Preview | null>(null);
  const latest = useRef(0);

  return (
    <div className="flex flex-col gap-6">
      <TextTransformShell
        fields={fields}
        sample={s.sample}
        runOnEmpty
        input={{ label: s.inputLabel, placeholder: s.inputPlaceholder }}
        output={{ label: s.outputLabel, filename: 'optimized.svg', mime: SVG_TYPE }}
        transform={async (input, options, signal) => {
          const run = ++latest.current;
          if (input.trim() === '') {
            setPreview(null);
            return '';
          }
          try {
            const result = resultFromOutcome(
              await worker.run(
                (api): Promise<OptimizeOutcome> => api.optimize(input, options),
                signal,
              ),
            );
            if (run === latest.current) {
              setPreview({
                before: new Blob([input], { type: SVG_TYPE }),
                after: new Blob([result.output], { type: SVG_TYPE }),
                noNamespace: result.noNamespace,
              });
            }
            return { output: result.output, notice: savingsNotice(result) };
          } catch (error) {
            if (run === latest.current) setPreview(null);
            throw error;
          }
        }}
      />
      <Pane title={s.previewTitle}>
        {preview ? (
          <div className="flex flex-col gap-3">
            {preview.noNamespace ? (
              <Notice tone="warn">{s.previewNoNamespace}</Notice>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                <PreviewImage label={s.before} alt={s.beforeAlt} blob={preview.before} />
                <PreviewImage label={s.after} alt={s.afterAlt} blob={preview.after} />
              </div>
            )}
            <p className="text-sm text-ink-soft">{s.previewNote}</p>
          </div>
        ) : (
          <p className="text-sm text-ink-soft">{s.previewEmpty}</p>
        )}
      </Pane>
    </div>
  );
}
