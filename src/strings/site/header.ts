import { defineStrings } from '@/lib/strings';

export const s = defineStrings('site/header', {
  home: (name: string) => `${name} home`,
  yourTools: 'Your tools',
  favorites: 'Favorites',
  recent: 'Recent',
  categories: 'Categories',
  switchBetweenLightAndDark: 'Switch between light and dark theme',
  switchTheme: 'Switch theme',
  ctrl: 'Ctrl',
  searchPlaceholder: 'Search tools…',
  searchLabel: 'Search tools',
  paletteSearchPlaceholder: 'Search tools: merge pdf, json, resize…',
  closeSearch: 'Close search',
  esc: 'esc',
  searchCouldNotLoad: 'Search could not load. Check your connection and try again.',
});
