'use client';

import { useEffect, useState } from 'react';
import { reportCaughtError } from '@/site/error-reports-setting';
import { attemptChunkReload, isLoadFailure, pageNavigation } from '@/site/load-failure';
import { offlineStore } from '@/site/offline-client';
import { s } from '@/strings/site/error';

/**
 * Route-level fallback for errors outside ToolBoundary (for example a route
 * ChunkLoadError after a new deploy or a DOM mutation error). Kept minimal and
 * free of heavy UI imports because Next.js ships the root error boundary with
 * every route's shared scripts.
 */
export default function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const loadFailure = isLoadFailure(error);
  const online = typeof navigator !== 'undefined' && navigator.onLine;
  const [settledError, setSettledError] = useState<Error | null>(null);

  useEffect(() => {
    let active = true;
    if (!loadFailure) {
      reportCaughtError(error);
    } else if (!attemptChunkReload(window.location.pathname)) {
      queueMicrotask(() => {
        if (active) setSettledError(error);
      });
      if (navigator.onLine && !offlineStore.get().stale) reportCaughtError(error);
    }
    return () => {
      active = false;
    };
  }, [error, loadFailure]);

  if (loadFailure && online && settledError !== error) {
    return <div data-route-reloading aria-busy="true" />;
  }

  const shouldReload = loadFailure && (offlineStore.get().stale || online);

  return (
    <div data-route-error>
      <div role="alert">
        <h1>{loadFailure ? s.didNotFinish : s.ranIntoProblem}</h1>
        <p>{loadFailure && !shouldReload ? s.checkConnection : s.reloadHelps}</p>
        <div>
          {shouldReload || !loadFailure ? (
            <button type="button" data-primary onClick={() => pageNavigation.reload()}>
              {s.reloadPage}
            </button>
          ) : null}
          {!shouldReload ? (
            <button type="button" onClick={reset}>
              {s.tryAgain}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
