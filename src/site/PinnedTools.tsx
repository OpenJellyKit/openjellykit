'use client';

import type { CSSProperties, ReactNode } from 'react';
import { toolPath } from '@/lib/tool-path';
import { useMounted, useStore } from '@/ui/store-hooks';
import { hueOf, type CategoryHues } from './category-hues';
import { Link } from './Link';
import { favoritesStore, recentsStore, type Pinned } from './user-data';

export type HomePinsWords = {
  yourTools: string;
  favorites: string;
  recent: string;
};

function Chips({
  label,
  icon,
  items,
  hues,
}: {
  label: string;
  icon: ReactNode;
  items: readonly Pinned[];
  hues: CategoryHues;
}) {
  if (items.length === 0) return null;
  return (
    <div className="flex items-start gap-3">
      <h2 className="label-caps flex h-8 w-24 shrink-0 items-center gap-1.5 [&>svg]:size-3.5">
        {icon}
        <span>{label}</span>
      </h2>
      <ul className="flex min-w-0 flex-wrap gap-1.5">
        {items.map((item) => (
          <li key={item.id} className="min-w-0">
            <Link
              href={toolPath(item.id)}
              style={{ '--hue': hueOf(hues, item.id) } as CSSProperties}
              className="flex h-8 max-w-full press items-center gap-2 rounded-md border border-line bg-surface px-2.5 text-[13px] font-medium text-ink-soft shadow-lift hover:border-line-strong hover:text-ink"
            >
              <span aria-hidden="true" className="cat-dot size-1.5 shrink-0 rounded-full" />
              <span className="truncate">{item.title}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Favorites and recent tools on the home page. Hidden for first-time visitors.
 * The wrapper reserves its height before hydration (see the boot script) so
 * the page does not jump for returning visitors.
 *
 * The full lists on /favorites/ and /recent/ are in PinnedList.tsx, a separate
 * module so that the home page does not carry them.
 */
export function HomePins({
  hues,
  favoritesIcon,
  recentIcon,
  words,
}: {
  hues: CategoryHues;
  favoritesIcon: ReactNode;
  recentIcon: ReactNode;
  words: HomePinsWords;
}) {
  const mounted = useMounted();
  const favorites = useStore(favoritesStore);
  const recents = useStore(recentsStore);
  const favoriteIds = new Set(favorites.map((item) => item.id));
  const recentOnly = recents.filter((item) => !favoriteIds.has(item.id)).slice(0, 8);
  const empty = favorites.length === 0 && recentOnly.length === 0;

  return (
    <div data-pins-slot data-ready={mounted || undefined}>
      {mounted && !empty ? (
        <section aria-label={words.yourTools} className="flex animate-fade flex-col gap-2.5 pb-10">
          <Chips
            label={words.favorites}
            icon={favoritesIcon}
            items={favorites.slice(0, 12)}
            hues={hues}
          />
          <Chips label={words.recent} icon={recentIcon} items={recentOnly} hues={hues} />
        </section>
      ) : null}
    </div>
  );
}
