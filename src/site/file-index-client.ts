'use client';

/**
 * Loads the index the launcher ranks tools from, once per page, on demand.
 * It is the site's own static file; the service worker keeps a copy, so a
 * drop works with no connection too.
 */
import { useEffect, useState } from 'react';
import { CATEGORY_IDS } from '@/content/categories';
import { FILE_INDEX_PATH, parseFileIndex, type RankTool } from '@/lib/file-rank';

let pending: Promise<RankTool[]> | null = null;
let ready: RankTool[] | null = null;

async function fetchIndex(): Promise<RankTool[]> {
  const response = await fetch(FILE_INDEX_PATH);
  if (!response.ok) throw new Error(`File index responded ${response.status}`);
  const tools = parseFileIndex(await response.json(), CATEGORY_IDS);
  // Another version of the file: this page's code cannot rank from it.
  if (!tools) throw new Error('File index is not a version this page understands');
  return tools;
}

export function loadFileIndex(): Promise<RankTool[]> {
  if (!pending) {
    pending = fetchIndex().then(
      (tools) => {
        ready = tools;
        return tools;
      },
      (error: unknown) => {
        // The next call tries again: the connection may be back.
        pending = null;
        throw error;
      },
    );
  }
  return pending;
}

export type FileIndexState =
  | { status: 'loading'; tools: null }
  | { status: 'ready'; tools: RankTool[] }
  | { status: 'error'; tools: null };

/** The index, and a way to try again after a failure. */
export function useFileIndex(): FileIndexState & { retry: () => void } {
  const [state, setState] = useState<FileIndexState>(() =>
    ready ? { status: 'ready', tools: ready } : { status: 'loading', tools: null },
  );
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (state.status === 'ready') return;
    let alive = true;
    loadFileIndex().then(
      (tools) => alive && setState({ status: 'ready', tools }),
      () => alive && setState({ status: 'error', tools: null }),
    );
    return () => {
      alive = false;
    };
    // `attempt` is the only thing that should start another try.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  return {
    ...state,
    retry: () => {
      setState({ status: 'loading', tools: null });
      setAttempt((current) => current + 1);
    },
  };
}
