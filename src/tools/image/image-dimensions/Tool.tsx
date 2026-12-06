'use client';

import { Ruler } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { decodeImage, sniffBlob } from '@/engines/image-canvas';
import { isToolError } from '@/lib/errors';
import {
  Button,
  Dropzone,
  EmptyState,
  Notice,
  ProgressBar,
  Readout,
  ToolLayout,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import { buildReadout, type Measurement } from './logic';
import { s } from './strings';

async function measure(file: File, signal: AbortSignal): Promise<Measurement | null> {
  const base = { name: file.name, bytes: file.size };
  const sniffed = await sniffBlob(file).catch(() => null);
  if (signal.aborted) return null;
  const header = { format: sniffed?.format ?? null, animated: sniffed?.animated ?? false };
  try {
    const image = await decodeImage(file, { signal });
    image.close();
    return { ...base, ...header, width: image.width, height: image.height, upright: true };
  } catch (error) {
    if (signal.aborted) return null;
    if (sniffed?.width && sniffed.height) {
      return { ...base, ...header, width: sniffed.width, height: sniffed.height, upright: false };
    }
    return {
      ...base,
      ...header,
      upright: false,
      error: isToolError(error) ? error.message : s.unreadable,
    };
  }
}

export default function ImageDimensions() {
  const runtime = useToolRuntime();
  const { admit } = useInputLimits();
  const [files, setFiles] = useState<File[]>([]);
  const [results, setResults] = useState<Measurement[]>([]);
  const [messages, setMessages] = useState<string[]>([]);
  const generation = useRef(0);

  useEffect(() => {
    const run = ++generation.current;
    const start = results.length;
    if (start >= files.length) return;
    const controller = new AbortController();
    void (async () => {
      for (const file of files.slice(start)) {
        const measured = await measure(file, controller.signal);
        if (!measured || controller.signal.aborted || generation.current !== run) return;
        setResults((current) => [...current, measured]);
      }
    })();
    return () => {
      generation.current += 1;
      controller.abort();
    };
    // Measuring restarts only when files are added; results growing must not restart it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [files]);

  const onFiles = (incoming: File[]) => {
    const held = files.reduce((sum, file) => sum + file.size, 0);
    const intake = admit(incoming, { count: files.length, bytes: held });
    setMessages([...intake.refused, ...intake.warnings]);
    if (intake.accepted.length > 0) setFiles((current) => [...current, ...intake.accepted]);
  };

  const clear = () => {
    generation.current++;
    setFiles([]);
    setResults([]);
    setMessages([]);
  };

  const readout = useMemo(
    () => (results.length > 0 ? buildReadout(results, files.length) : null),
    [results, files.length],
  );
  const busy = results.length < files.length;

  return (
    <ToolLayout>
      <Dropzone
        accept={runtime?.files?.accept ?? []}
        multiple
        onFiles={onFiles}
        title={s.dropTitle}
        hint={s.dropHint}
        compact={files.length > 0}
      />
      {messages.map((message) => (
        <Notice key={message} tone="warn" role="alert">
          {message}
        </Notice>
      ))}
      {files.length === 0 ? (
        <EmptyState icon={<Ruler aria-hidden="true" />} title={s.emptyTitle}>
          {s.emptyText}
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-4">
          {busy ? (
            <ProgressBar
              value={results.length / files.length}
              label={s.measuring(results.length + 1, files.length)}
            />
          ) : null}
          {readout ? <Readout data={readout} /> : null}
          <div>
            <Button variant="secondary" onClick={clear}>
              {s.clear}
            </Button>
          </div>
        </div>
      )}
    </ToolLayout>
  );
}
