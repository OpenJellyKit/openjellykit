import { defineStrings } from '@/lib/strings';

export const s = defineStrings('site/home-search', {
  matchingTools: 'Matching tools',
  searchTools: (toolCount: number) => `Search ${toolCount} tools`,
  whatDoYouNeedTo: 'Search tools, or drop a file',
  clearSearch: 'Clear the search',
  searchCouldNotLoad: 'Search could not load. Check your connection and try again.',
});
