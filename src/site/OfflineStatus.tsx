'use client';

import { usePathname } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { reportVisit, startOffline, useOfflineState } from './offline-client';

/**
 * Lives in the site header. It starts offline support, reports each page that
 * is opened so the service worker saves it, and shows a strip under the header
 * in the two situations a person should know about:
 *
 *   - the browser is offline (pages opened before still work), and
 *   - the page is from a build that has since been replaced.
 *
 * The strip is a live region that is always in the document, so a screen
 * reader announces it when its text appears.
 *
 * Its words, icons and the offline notice come from the server component that
 * renders this (SiteHeader), as plain markup: this script is on every page,
 * and it only decides which of them shows.
 */
export function OfflineStatus({
  offlineNotice,
  staleText,
  reloadLabel,
}: {
  /** The whole strip shown when the browser is offline. */
  offlineNotice: ReactNode;
  /** Says a newer build has been published. */
  staleText: ReactNode;
  /** The reload button's icon and words. */
  reloadLabel: ReactNode;
}) {
  const pathname = usePathname();
  const { online, stale, statuses } = useOfflineState();
  const saved = statuses[pathname]?.saved === true;

  useEffect(() => {
    startOffline();
  }, []);

  useEffect(() => {
    reportVisit(pathname);
  }, [pathname]);

  return (
    <div
      role="status"
      data-offline-strip={stale ? 'stale' : online ? 'online' : 'offline'}
      // Set once the worker has saved this page; the offline tests wait for it.
      data-offline-saved={saved || undefined}
    >
      {stale ? (
        <p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-t border-line bg-accent-soft px-4 py-1.5 text-[13px] text-ink">
          {staleText}
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center gap-1.5 rounded-sm font-medium text-accent-text underline underline-offset-2 [&>svg]:size-3.5"
          >
            {reloadLabel}
          </button>
        </p>
      ) : !online ? (
        offlineNotice
      ) : null}
    </div>
  );
}
