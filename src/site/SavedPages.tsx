'use client';

import { RotateCw } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '@/ui/Button';
import { Notice } from '@/ui/feedback';
import { useMounted } from '@/ui/store-hooks';
import { Link } from './Link';
import { offlineSupported, useOfflineState } from './offline-client';
import { listSavedPages, type SavedPage } from './offline-manage';
import { s } from '@/strings/site/offline-page';

const OFFLINE_PATH = '/offline/';

/** "Merge PDF · Site" -> "Merge PDF"; the home page's title is the site's own. */
function label(page: SavedPage): string {
  if (page.path === '/') return s.home;
  return page.title.split(' · ')[0] || page.path;
}

/**
 * The body of the offline page. The service worker shows this page in place
 * of any page that is not saved when there is no connection, so it first says
 * which address could not be shown, then lists everything that can be.
 */
export function SavedPages() {
  const pathname = usePathname();
  const { revision } = useOfflineState();
  const [pages, setPages] = useState<SavedPage[] | null>(null);
  const mounted = useMounted();
  // Shown in place of another page: the address bar still has that page's path.
  // Decided after hydration, because the saved HTML was rendered for /offline/.
  const standingIn = mounted && pathname !== OFFLINE_PATH;

  useEffect(() => {
    let current = true;
    if (!offlineSupported()) {
      // Nothing to ask; resolve on a later tick so the effect stays async.
      void Promise.resolve().then(() => current && setPages([]));
    } else {
      void listSavedPages().then((list) => current && setPages(list));
    }
    return () => {
      current = false;
    };
  }, [revision]);

  const tools = (pages ?? []).filter((page) => page.path.split('/').length === 4);
  const others = (pages ?? []).filter((page) => page.path.split('/').length !== 4);

  return (
    <div className="flex max-w-3xl flex-col gap-8">
      {standingIn ? (
        <Notice
          tone="warn"
          role="alert"
          title={s.thisPageIsNot}
          actions={
            <Button
              size="sm"
              icon={<RotateCw aria-hidden="true" />}
              onClick={() => window.location.reload()}
            >
              {s.tryAgain}
            </Button>
          }
        >
          {s.thereIsNoConnectionAnd} <code className="font-mono text-[13px]">{pathname}</code>{' '}
          {s.hasNotBeenOpened}
        </Notice>
      ) : null}

      <section aria-labelledby="saved-tools-heading" data-saved-pages={pages ? 'ready' : 'loading'}>
        <h2 id="saved-tools-heading" className="label-caps mb-2">
          {s.toolsSavedOnThisDevice}
        </h2>
        {pages === null ? (
          <div className="min-h-24" aria-busy="true" />
        ) : tools.length === 0 ? (
          <p className="rounded-lg border border-dashed border-line-strong px-4 py-6 text-sm text-ink-soft">
            {s.noneYetOpenA}
          </p>
        ) : (
          <ul className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-line grid-ruled sm:grid-cols-2">
            {tools.map((page) => (
              <li key={page.path} className="flex min-w-0 bg-surface">
                <Link
                  href={page.path}
                  className="min-w-0 flex-1 truncate px-4 py-3 text-sm font-medium text-ink shade hover:bg-accent-soft focus-visible:-outline-offset-2"
                >
                  {label(page)}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {others.length > 0 ? (
        <section aria-labelledby="saved-pages-heading">
          <h2 id="saved-pages-heading" className="label-caps mb-2">
            {s.otherSavedPages}
          </h2>
          <ul className="flex flex-wrap gap-2">
            {others.map((page) => (
              <li key={page.path}>
                <Link
                  href={page.path}
                  className="flex h-9 items-center rounded-md border border-line bg-surface px-3 text-[13px] font-medium text-ink-soft shade hover:border-line-strong hover:text-ink"
                >
                  {label(page)}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
