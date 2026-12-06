'use client';

import { useCallback, useEffect, useState } from 'react';
import type { Readout as ReadoutData } from '@/lib/readout';
import { Button, ErrorNotice, Pane, Readout, Spinner, ToolLayout } from '@/ui';
import { collectSignals } from './collect';
import { fingerprintReadout } from './logic';
import { s } from './strings';

export default function BrowserFingerprintViewer() {
  const [readout, setReadout] = useState<ReadoutData | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(true);

  const settle = useCallback((work: Promise<ReadoutData>) => {
    work
      .then((next) => setReadout(next))
      .catch((caught: unknown) => setError(caught))
      .finally(() => setBusy(false));
  }, []);

  useEffect(() => {
    settle(collectSignals().then(fingerprintReadout));
  }, [settle]);

  function read() {
    setBusy(true);
    setError(null);
    settle(collectSignals().then(fingerprintReadout));
  }

  return (
    <ToolLayout>
      <Pane
        title={s.paneTitle}
        actions={
          <Button size="sm" variant="ghost" onClick={read} disabled={busy}>
            {s.refresh}
          </Button>
        }
      >
        {busy && !readout ? (
          <p className="flex items-center gap-2 text-sm text-ink-soft" role="status">
            <Spinner />
            {s.reading}
          </p>
        ) : null}
        {error ? <ErrorNotice error={error} /> : null}
        {readout ? <Readout data={readout} /> : null}
      </Pane>
    </ToolLayout>
  );
}
