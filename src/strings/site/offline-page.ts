import { defineStrings } from '@/lib/strings';

export const s = defineStrings('site/offline-page', {
  home: 'Home',
  thisPageIsNot: 'This page is not saved on this device',
  tryAgain: 'Try again',
  thereIsNoConnectionAnd: 'There is no connection, and',
  hasNotBeenOpened:
    'has not been opened in this browser before, so there is no copy of it to show. Reconnect and try again, or open one of the pages below.',
  toolsSavedOnThisDevice: 'Tools saved on this device',
  noneYetOpenA: 'None yet. Open a tool while you are connected and it is kept here automatically.',
  otherSavedPages: 'Other saved pages',
  offline: 'Offline',
  savedOnThisDevice: 'Saved on this device',
  everyPageYouOpen:
    'Every page you open is kept in this browser, with the code it needs, so it opens and runs with no connection. Tools that use a large engine keep it after their first run.',
});
