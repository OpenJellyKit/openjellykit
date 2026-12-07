'use client';

import { AudioLines, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState, type ComponentType } from 'react';
import { isAbortError } from '@/lib/errors';
import {
  Button,
  Dropzone,
  EmptyState,
  ErrorNotice,
  preloadResultBar,
  Spinner,
  ToolLayout,
  useFieldValues,
  useInputLimits,
  useToolRuntime,
} from '@/ui';
import type * as studioModule from './Editor';
import type { EditorProps, Track } from './Editor';
import { fields } from './options';
import { s } from './strings';

/*
 * No shell holds a waveform to trim on, so this is a custom layout. This file
 * is only the way in: the drop area and the sample. The trimmer (./Editor,
 * with the decoder, the waveform and the player) is fetched when the first
 * track is asked for, so the page opens with little script of its own.
 */

const FALLBACK_ACCEPT: readonly string[] = ['audio/*', 'video/*'];

type Studio = typeof studioModule;
type Opened = { Editor: ComponentType<EditorProps>; track: Track };

export default function RingtoneMaker() {
  // Held here, not in the trimmer, so the fades and the format outlast a change of track.
  const options = useFieldValues(fields);
  const { checkFile, warnFile } = useInputLimits();
  const runtime = useToolRuntime();
  const accept = runtime?.files?.accept ?? FALLBACK_ACCEPT;
  const [opened, setOpened] = useState<Opened | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const loadAbort = useRef<AbortController | null>(null);
  const count = useRef(0);

  useEffect(
    () => () => {
      loadAbort.current?.abort();
      loadAbort.current = null;
    },
    [],
  );

  /** Opens whatever `make` decodes, unless another track was asked for meanwhile. */
  async function load(
    label: string,
    make: (studio: Studio, signal: AbortSignal) => Promise<Omit<Track, 'id'>>,
  ): Promise<void> {
    loadAbort.current?.abort();
    const controller = new AbortController();
    loadAbort.current = controller;
    setLoading(label);
    setError(null);
    // A track is on its way: a result is likely, so the bar that will hold it is fetched now.
    preloadResultBar();
    try {
      const studio = await import('./Editor');
      controller.signal.throwIfAborted();
      const made = await make(studio, controller.signal);
      if (controller.signal.aborted) return;
      count.current += 1;
      setOpened({ Editor: studio.Editor, track: { ...made, id: count.current } });
    } catch (caught) {
      if (!controller.signal.aborted && !isAbortError(caught)) setError(caught);
    } finally {
      if (loadAbort.current === controller) {
        loadAbort.current = null;
        setLoading(null);
      }
    }
  }

  function open(file: File | undefined) {
    if (!file) return;
    // Decided from the size alone: a file over the tool's limit is never decoded.
    const refusal = checkFile(file);
    if (refusal) {
      setError(refusal);
      return;
    }
    void load(s.opening, async (studio, signal) => ({
      audio: await studio.openFile(file, signal),
      name: file.name,
      warning: warnFile(file),
    }));
  }

  function openSample() {
    void load(s.makingSample, async (studio) => ({
      audio: await studio.openSample(),
      name: s.sampleName,
      warning: null,
    }));
  }

  function remove() {
    loadAbort.current?.abort();
    loadAbort.current = null;
    setLoading(null);
    setOpened(null);
    setError(null);
  }

  if (opened) {
    const { Editor, track } = opened;
    return (
      <Editor
        // A new track is a new trimmer: nothing of the last selection or ringtone carries over.
        key={track.id}
        track={track}
        options={options}
        accept={accept}
        loading={loading}
        loadError={error}
        onOpen={open}
        onRemove={remove}
      />
    );
  }

  return (
    <ToolLayout>
      <Dropzone
        accept={accept}
        multiple={false}
        title={s.dropTitle}
        hint={s.dropHint}
        disabled={loading !== null}
        onFiles={([file]) => open(file)}
      />
      <EmptyState
        icon={loading ? <Spinner /> : <AudioLines aria-hidden="true" />}
        title={loading ?? s.emptyTitle}
        actions={
          <Button
            icon={<Sparkles aria-hidden="true" />}
            onClick={openSample}
            disabled={loading !== null}
          >
            {s.useSample}
          </Button>
        }
      >
        {s.emptyHint}
      </EmptyState>
      <p role="status" className="sr-only">
        {loading ?? ''}
      </p>
      {error ? <ErrorNotice error={error} /> : null}
    </ToolLayout>
  );
}
