'use client';

import { Analytics } from '@vercel/analytics/react';
import { useParams, usePathname } from 'next/navigation';
import {
  narrowReferrer,
  redactEvent,
  referrerIsBare,
  routePattern,
  type OutgoingEvent,
} from '@/lib/analytics';
import { useMounted, useStore } from '@/ui/store-hooks';
import { settingsStore } from './user-data';

const INSIGHTS_SCRIPT = '/_vercel/insights/script.js';

/*
 * The analytics script takes the referrer from the document, not from the
 * event `beforeSend` is shown, so the document is made to answer with the bare
 * site first. This runs when the browser loads this module, which is before
 * anything in it can render and therefore before the script can be on the page.
 * If the document will not take it, the script is never loaded at all.
 */
const referrerNarrowed = typeof document !== 'undefined' && narrowReferrer(document);

/**
 * Every event the analytics script wants to send comes through here first.
 * The setting is read again at send time, so switching counting off in
 * Settings takes effect on the very next event.
 */
function beforeSend<T extends OutgoingEvent>(event: T): T | null {
  if (settingsStore.get().pageViews === 'off') return null;
  // The script reads the referrer in the same step in which it calls this
  // hook. Unless the document answers with a bare site right now, send nothing.
  if (!referrerIsBare(document)) return null;
  return redactEvent(event);
}

/**
 * Cookieless page-view counting with Vercel Web Analytics. The root layout
 * imports this only in builds where `siteConfig.analytics` is on, which is
 * production on Vercel: the script it loads, /_vercel/insights/script.js,
 * exists nowhere else. That build-time switch is also what keeps local
 * development, `pnpm serve` and the browser tests from ever asking for it.
 *
 * It sends one event per page opened: the path, with no query string and no
 * fragment (see `redactEvent`), and the route pattern. The first one after a
 * page load also names the site the visitor came from, never the page on it
 * (see `narrowReferrer`). Nothing a person types into a tool is ever part of
 * it, and no custom events are sent.
 *
 * The plain React component is used rather than the Next.js one because the
 * latter reads the query string to work out the route. Here the route comes
 * from the path and the route's own parameters only.
 */
export function SiteAnalytics() {
  const mounted = useMounted();
  const settings = useStore(settingsStore);
  const pathname = usePathname();
  const params = useParams();

  // Nothing is decided until the stored setting can be read, and nothing is
  // requested while offline, where the script could only fail to load.
  if (!mounted || !referrerNarrowed || settings.pageViews === 'off' || !navigator.onLine) {
    return null;
  }

  return (
    <Analytics
      // Always this exact first-party script: never the debug build from another
      // origin, and not the randomised path Vercel can configure at build time.
      // A fixed path is one a person, or their content blocker, can recognise.
      mode="production"
      scriptSrc={INSIGHTS_SCRIPT}
      framework="next"
      path={pathname}
      route={routePattern(pathname, params)}
      beforeSend={beforeSend}
    />
  );
}
