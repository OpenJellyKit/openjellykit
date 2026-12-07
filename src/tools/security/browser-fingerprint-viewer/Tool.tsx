'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Readout as ReadoutData } from '@/lib/readout';
import { Button, ErrorNotice, Pane, Readout, Spinner, ToolLayout } from '@/ui';
import { collectSignals } from './collect';
import { fingerprintReadout } from './logic';
import { s } from './strings';

export default function BrowserFingerprintViewer() {
  const [readout, setReadout] = useState<ReadoutData | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(true);
  const mounted = useRef(true);
  const runToken = useRef(0);

  const settle = useCallback((work: Promise<ReadoutData>) => {
    const token = ++runToken.current;
    work
      .then((next) => {
        if (!mounted.current || runToken.current !== token) return;
        setReadout(next);
        setError(null);
      })
      .catch((caught: unknown) => {
        if (!mounted.current || runToken.current !== token) return;
        setError(caught);
      })
      .finally(() => {
        if (!mounted.current || runToken.current !== token) return;
        setBusy(false);
      });
  }, []);

  useEffect(() => {
    mounted.current = true;
    settle(collectSignals().then(fingerprintReadout));
    return () => {
      mounted.current = false;
      runToken.current += 1;
    };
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
