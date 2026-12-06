'use client';

import { Star } from 'lucide-react';
import { useEffect, useState } from 'react';
import { cx } from '@/lib/cx';
import { useStore } from '@/ui/store-hooks';
import { toast } from '@/ui/toast';
import { favoritesStore, isFavorite, recordVisit, toggleFavorite, type Pinned } from './user-data';
import { s } from '@/strings/site/tool';

/** Adds the tool to "recently used" when its page is opened. Renders nothing. */
export function VisitRecorder({ id, title }: Pinned) {
  useEffect(() => {
    recordVisit({ id, title });
  }, [id, title]);
  return null;
}

export function FavoriteButton({ id, title }: Pinned) {
  const favorites = useStore(favoritesStore);
  const active = isFavorite(favorites, id);
  // The star arrives only when it is pressed, never when the page opens on a favorite.
  const [pressed, setPressed] = useState(false);
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={() => {
        const added = toggleFavorite({ id, title });
        setPressed(true);
        toast(added ? s.addedToFavorites : s.removedFromFavorites, { tone: 'ok' });
      }}
      className={cx(
        'inline-flex h-9 shrink-0 press items-center gap-1.5 rounded-md border px-3 text-[13px] font-medium',
        active
          ? 'border-accent-line bg-accent-soft text-ink'
          : 'border-field bg-surface text-ink-soft shadow-lift hover:bg-sunken hover:text-ink',
      )}
    >
      <Star
        aria-hidden="true"
        className={cx(
          'size-4',
          active && 'fill-accent text-accent',
          active && pressed && 'animate-star',
        )}
      />
      <span>{active ? s.favorited : s.favorite}</span>
    </button>
  );
}
