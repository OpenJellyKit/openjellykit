'use client';

import { CircleCheck, CloudDownload } from 'lucide-react';
import { useOfflineState } from './offline-client';
import { s } from '@/strings/site/tool';

/**
 * One line under a tool's title saying whether this tool will work with no
 * connection, as reported by the service worker for this exact page:
 *
 *   "Available offline"         the page, all of the tool's code and any
 *                               engine it uses are saved on this device
 *   "Offline after first run"   everything is saved except an engine, which
 *                               is only downloaded when the tool first runs
 *
 * It is drawn like the facts beside it: the server component that places it
 * passes their class.
 *
 * It renders nothing until the worker has answered, and nothing at all where
 * offline support is not active (development, or a browser without service
 * workers), so it never claims more than is true.
 */
export function OfflineFact({ path, className }: { path: string; className: string }) {
  const status = useOfflineState().statuses[path];
  if (!status?.saved) return null;

  const enginesReady = Object.values(status.engines).every(Boolean);
  return (
    <li data-offline-fact={enginesReady ? 'ready' : 'engine'} className={className}>
      {enginesReady ? <CircleCheck aria-hidden="true" /> : <CloudDownload aria-hidden="true" />}
      <span>{enginesReady ? s.availableOffline : s.offlineAfterFirstRun}</span>
    </li>
  );
}
