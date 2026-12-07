'use client';

import { useRef, useState } from 'react';
import { ErrorNotice, useToolRuntime } from '@/ui';
import { loadBench, readyBench, type Bench } from './bench';
import { Start } from './Start';
import { s } from './strings';
import type { JoinRequest } from './Workbench';

/**
 * The page as it opens: where to drop clips, and sample clips to try. The workbench that lists
 * and joins them is fetched at the first sign it will be wanted and takes over from the first
 * clips on.
 */
export default function VideoMerger() {
  const runtime = useToolRuntime();
  const [bench, setBench] = useState<Bench | null>(readyBench);
  const [request, setRequest] = useState<JoinRequest | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const asked = useRef(0);

  /** Fetches the workbench once. Asked for when the pointer or the focus reaches the tool. */
  async function wantBench(): Promise<Bench | null> {
    if (bench) return bench;
    try {
      const arrived = await loadBench();
      setBench(arrived);
      return arrived;
    } catch (caught) {
      setError(caught);
      return null;
    }
  }

  /** Opens the workbench on these clips, or on sample clips made here when there are none. */
  async function start(files: File[] | null) {
    setError(null);
    setBusy(files ? s.opening : s.makingSample);
    try {
      const [arrived, clips] = await Promise.all([
        wantBench(),
        files ?? import('./sample').then(({ makeSampleClips }) => makeSampleClips()),
      ]);
      if (arrived) {
        asked.current += 1;
        setRequest({ id: asked.current, files: clips });
      }
    } catch (caught) {
      setError(caught);
    } finally {
      setBusy(null);
    }
  }

  if (bench && request) return <bench.Workbench request={request} />;

  return (
    <div
      className="min-w-0"
      onPointerEnter={() => void wantBench()}
      onFocus={() => void wantBench()}
    >
      <Start
        accept={runtime?.files?.accept}
        onFiles={(files) => void start(files)}
        onSample={() => void start(null)}
        busy={busy}
      >
        {error ? <ErrorNotice error={error} /> : null}
      </Start>
    </div>
  );
}
