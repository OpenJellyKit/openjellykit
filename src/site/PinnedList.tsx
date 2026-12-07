'use client';

import { History, Star, X } from 'lucide-react';
import { useEffect, useRef, type CSSProperties } from 'react';
import { toolPath } from '@/lib/tool-path';
import { Button, buttonClass } from '@/ui/Button';
import { EmptyState } from '@/ui/feedback';
import { useMounted, useStore } from '@/ui/store-hooks';
import { hueOf, type CategoryHues } from './category-hues';
import { Link } from './Link';
import { useSearchEngine } from './search-client';
import { favoritesStore, recentsStore } from './user-data';
import { s } from '@/strings/site/pinned';

/** The full list on /favorites/ and /recent/. */
export function PinnedList({ kind, hues }: { kind: 'favorites' | 'recents'; hues: CategoryHues }) {
  const mounted = useMounted();
  const store = kind === 'favorites' ? favoritesStore : recentsStore;
  const items = useStore(store);
  // Descriptions come from the search index; titles are available immediately.
  const { engine } = useSearchEngine(mounted && items.length > 0);

  // A remove button goes away with what it removed. Focus then moves to the
  // next item's button, else the previous one's, else the page heading, so a
  // keyboard or screen reader user is not sent back to the top of the page.
  const removeButtons = useRef(new Map<string, HTMLButtonElement>());
  const focusAfterRemoval = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    const target = focusAfterRemoval.current;
    if (target === undefined) return;
    focusAfterRemoval.current = undefined;
    const button = target ? removeButtons.current.get(target) : undefined;
    if (button) {
      button.focus();
      return;
    }
    const heading = document.querySelector<HTMLElement>('main h1');
    if (!heading) return;
    if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1;
    heading.focus();
  }, [items]);

  function remove(index: number) {
    const next = items[index + 1] ?? items[index - 1];
    focusAfterRemoval.current = next ? next.id : null;
    store.set((current) => current.filter((entry) => entry.id !== items[index]?.id));
  }

  if (!mounted) return <div className="min-h-64" aria-busy="true" />;

  if (items.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-line-strong">
        <EmptyState
          icon={kind === 'favorites' ? <Star aria-hidden="true" /> : <History aria-hidden="true" />}
          title={kind === 'favorites' ? s.noFavoritesYet : s.nothingHereYet}
          actions={
            <Link href="/" className={buttonClass('primary', 'md')}>
              {s.browseTools}
            </Link>
          }
        >
          {kind === 'favorites' ? s.openAnyToolAnd : s.toolsYouOpenAre}
        </EmptyState>
      </div>
    );
  }

  return (
    <>
      <ul className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-line shadow-lift grid-ruled sm:grid-cols-2 lg:grid-cols-3">
        {items.map((item, index) => {
          const doc = engine?.byId.get(item.id);
          return (
            <li key={item.id} className="flex min-w-0 items-stretch bg-surface">
              <Link
                href={toolPath(item.id)}
                style={{ '--hue': hueOf(hues, item.id) } as CSSProperties}
                className="flex min-w-0 flex-1 flex-col gap-1 px-4 py-3.5 shade hover:bg-accent-soft focus-visible:-outline-offset-2"
              >
                <span className="flex items-center gap-2">
                  <span aria-hidden="true" className="cat-dot size-2 shrink-0 rounded-full" />
                  <span className="truncate text-sm font-semibold text-ink">
                    {doc?.title ?? item.title}
                  </span>
                </span>
                <span className="line-clamp-2 min-h-[2.25rem] text-[13px] leading-snug text-ink-soft">
                  {doc?.description ?? ''}
                </span>
              </Link>
              <button
                ref={(button) => {
                  if (button) removeButtons.current.set(item.id, button);
                  else removeButtons.current.delete(item.id);
                }}
                type="button"
                aria-label={
                  kind === 'favorites' ? s.removeFavorite(item.title) : s.removeRecent(item.title)
                }
                onClick={() => remove(index)}
                className="flex w-10 shrink-0 items-center justify-center text-ink-faint shade hover:bg-sunken hover:text-ink focus-visible:-outline-offset-2"
              >
                <X aria-hidden="true" className="size-4" />
              </button>
            </li>
          );
        })}
      </ul>
      <div className="mt-4">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            focusAfterRemoval.current = null;
            store.clear();
          }}
        >
          {kind === 'favorites' ? s.removeAllFavorites : s.clearRecentTools}
        </Button>
      </div>
    </>
  );
}
