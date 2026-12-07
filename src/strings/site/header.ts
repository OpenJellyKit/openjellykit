import { defineStrings } from '@/lib/strings';

export const s = defineStrings('site/header', {
  home: (name: string) => `${name} home`,
  yourTools: 'Your tools',
  favorites: 'Favorites',
  recent: 'Recent',
  // The link to the repository. Its name is always the whole phrase; what is drawn of it grows
  // with the screen: the mark alone, then "Star", then "Star on GitHub".
  starOnGitHub: 'Star on GitHub',
  star: 'Star',
  onGitHub: 'on GitHub',
  starTitle: (name: string) => `Star ${name} on GitHub (opens in a new tab)`,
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
