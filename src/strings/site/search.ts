import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('site/search', {
  openAFile: 'Open a file…',
  searchResults: 'Search results',
  searchCouldNotLoad: 'Search could not load. Check your connection and reopen this window.',
  toMove: 'to move',
  toOpen: 'to open',
  results: (count: number) => pluralize(count, 'result'),
  matchingTools: 'Matching tools',
  searchCouldNotLoadInline: 'Search could not load. Check your connection and try again.',
  categories: 'Categories',
  tools: 'Tools',
  favorites: 'Favorites',
  recent: 'Recent',
  browse: 'Browse',
  closestMatches: 'Closest matches',
  nothingMatchesAll: (query: string) => `Nothing matches all of “${query}”.`,
  nothingMatches: (query: string) => `Nothing matches “${query}”.`,
  notHereYet: (title: string) => `Not here yet: ${title}`,
  closestTool: (title: string) => `Closest: ${title}`,
  closestCategory: (name: string) => `Closest: the ${name} tools`,
  allInCategory: (count: number, name: string) => `All ${pluralize(count, 'tool')} in ${name}`,
  showMore: (count: number) => `Show ${count} more`,
  browseAllCategories: 'Browse all categories',
  everyCategory: 'Every category on the home page',
});
