import { defineStrings } from '@/lib/strings';

export const s = defineStrings('site/tool', {
  loadingTool: 'Loading tool',
  thisToolDidNotFinish: 'This tool did not finish loading',
  thisToolRanIntoA: 'This tool ran into a problem',
  tryAgain: 'Try again',
  reloadPage: 'Reload page',
  checkYourConnectionAnd:
    'Check your connection and try again. Nothing you entered has left this device.',
  reloadingItUsuallyHelps: 'Reloading it usually helps. Nothing you entered has left this device.',
  thisToolIsNotAvailable: 'This tool is not available',
  notRegistered: (id: string) => `No tool is registered as ${id}.`,
  addedToFavorites: 'Added to favorites',
  removedFromFavorites: 'Removed from favorites',
  favorited: 'Favorited',
  favorite: 'Favorite',
  availableOffline: 'Available offline',
  offlineAfterFirstRun: 'Offline after first run',
});
