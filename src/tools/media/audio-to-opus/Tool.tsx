'use client';

import { useEffect, useState } from 'react';
import { decodeAudio, probeDuration, sniffSampleRate } from '@/engines/audio-buffer';
import { ToolError } from '@/lib/errors';
import { bytesToBlob } from '@/lib/files';
import { formatDuration } from '@/lib/format';
import { createWorkerClient, transfer, workerCallback } from '@/lib/worker';
import { FileConverterShell } from '@/shells';
import { Notice } from '@/ui';
import type { Stage } from './encode';
import { kilohertz, mimeOf, OPUS_RATE, outputName, rateNote, settingsFrom, wavRate } from './logic';
import { fields } from './options';
import type { OpusWorkerApi } from './opus.worker';
import { s } from './strings';
import { opusRates } from './support';

const worker = createWorkerClient<OpusWorkerApi>(
  () => new Worker(new URL('./opus.worker.ts', import.meta.url), { type: 'module' }),
);

/** Enough of a file's start to read its sample rate from the headers. */
const SNIFF_BYTES = 1024 * 1024;

let rates: Promise<number[]> | null = null;
const supportedRates = () => (rates ??= opusRates(2));

function serial(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0] ?? 1;
}

async function describe(file: File): Promise<string | undefined> {
  const supported = await supportedRates();
  // Where nothing can be encoded the notice above says so; the file is not worth opening.
  if (!supported.includes(OPUS_RATE)) return undefined;
  const [seconds, head] = await Promise.all([
    probeDuration(file),
    file.slice(0, SNIFF_BYTES).arrayBuffer(),
  ]);
  const bytes = new Uint8Array(head);
  const rate = wavRate(bytes) ?? sniffSampleRate(bytes);
  const parts = [
    seconds === undefined ? null : formatDuration(seconds),
    rate === null ? null : rateNote(rate, supported),
  ].filter((part): part is string => part !== null);
  return parts.length > 0 ? parts.join(' · ') : undefined;
}

const stageLabel = (stage: Stage, from: string): string =>
  stage === 'resampling' ? s.resampling(from) : stage === 'encoding' ? s.encoding : s.writing;

export default function AudioToOpus() {
  const [supported, setSupported] = useState<number[] | null>(null);
  useEffect(() => {
    let live = true;
    void supportedRates().then((list) => {
      if (live) setSupported(list);
    });
    return () => {
      live = false;
    };
  }, []);

  return (
    <div className="flex flex-col gap-4">
      {supported && !supported.includes(OPUS_RATE) ? (
        <Notice tone="warn" title={s.noEncoder}>
          {s.noEncoderDetail}
        </Notice>
      ) : null}
      <FileConverterShell
        fields={fields}
        actionLabel={s.action}
        dropTitle={s.dropTitle}
        zipName="opus-files.zip"
        describe={describe}
        convert={async (file, options, { signal, progress }) => {
          if (!(await supportedRates()).includes(OPUS_RATE)) {
            throw new ToolError(s.noEncoder, { detail: s.noEncoderDetail });
          }
          progress(null, s.decoding);
          // The length from the file's metadata lets audio far over the limit be refused before
          // the browser decodes it, which could take more memory than the tab has.
          const expectedSeconds = await probeDuration(file);
          const audio = await decodeAudio(file, { expectedSeconds, signal });
          signal.throwIfAborted();
          const from = kilohertz(audio.sampleRate);
          const buffers = audio.channels.map((channel) => channel.buffer as ArrayBuffer);
          const result = await worker.run(
            (api) =>
              api.encode(
                transfer(audio, buffers),
                settingsFrom(options, serial()),
                workerCallback((stage: Stage, fraction: number | null) =>
                  progress(fraction, stageLabel(stage, from)),
                ),
              ),
            signal,
          );
          return {
            name: outputName(file.name, options.container),
            blob: bytesToBlob(result.bytes, mimeOf(options.container)),
          };
        }}
      />
    </div>
  );
}
