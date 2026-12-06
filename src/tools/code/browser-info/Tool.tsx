'use client';

import { RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ToolError } from '@/lib/errors';
import { Button, CopyButton, ErrorNotice, Pane, Readout, ToolLayout } from '@/ui';
import { collect, parseAgent } from './collect';
import { browserReadout, readoutText, type ParsedAgent, type Snapshot } from './logic';
import { s } from './strings';

type State = { snapshot: Snapshot } | { error: unknown };

/** Tools render only in the browser, so the first read can happen during the first render. */
function read(): State {
  try {
    return { snapshot: collect() };
  } catch {
    return { error: new ToolError(s.readFailed) };
  }
}

export default function BrowserInfo() {
  const [state, setState] = useState<State>(read);
  const [agent, setAgent] = useState<ParsedAgent | null>(null);

  const refresh = useCallback(() => setState(read()), []);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Window size, orientation and connection change while the page is open.
    const later = () => {
      clearTimeout(timer);
      timer = setTimeout(refresh, 200);
    };
    window.addEventListener('resize', later);
    window.addEventListener('online', later);
    window.addEventListener('offline', later);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', later);
      window.removeEventListener('online', later);
      window.removeEventListener('offline', later);
    };
  }, [refresh]);

  const userAgent = 'snapshot' in state ? state.snapshot.userAgent : '';
  useEffect(() => {
    if (!userAgent) return;
    let live = true;
    parseAgent(userAgent).then(
      (parsed) => live && setAgent(parsed),
      () => live && setAgent(null),
    );
    return () => {
      live = false;
    };
  }, [userAgent]);

  const readout = useMemo(
    () => ('snapshot' in state ? browserReadout(state.snapshot, agent) : null),
    [state, agent],
  );

  return (
    <ToolLayout>
      <Pane
        title={s.title}
        actions={
          <div className="flex items-center gap-1">
            <CopyButton
              text={() => (readout ? readoutText(readout) : '')}
              label={s.copyReport}
              what={s.report}
              size="sm"
              variant="ghost"
              disabled={!readout}
            />
            <Button
              size="sm"
              variant="ghost"
              icon={<RefreshCw aria-hidden="true" />}
              onClick={refresh}
            >
              {s.refresh}
            </Button>
          </div>
        }
      >
        {readout ? (
          <Readout data={readout} />
        ) : (
          <ErrorNotice error={'error' in state ? state.error : null} />
        )}
      </Pane>
    </ToolLayout>
  );
}
