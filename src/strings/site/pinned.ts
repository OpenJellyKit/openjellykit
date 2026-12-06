import { defineStrings } from '@/lib/strings';

export const s = defineStrings('site/pinned', {
  yourTools: 'Your tools',
  favorites: 'Favorites',
  recent: 'Recent',
  noFavoritesYet: 'No favorites yet',
  nothingHereYet: 'Nothing here yet',
  browseTools: 'Browse tools',
  openAnyToolAnd:
    'Open any tool and press Favorite to keep it one click away. Favorites are stored in this browser only.',
  toolsYouOpenAre:
    'Tools you open are listed here so you can get back to them quickly. The list is stored in this browser only.',
  removeFavorite: (title: string) => `Remove ${title} from favorites`,
  removeRecent: (title: string) => `Remove ${title} from recent tools`,
  removeAllFavorites: 'Remove all favorites',
  clearRecentTools: 'Clear recent tools',
});
