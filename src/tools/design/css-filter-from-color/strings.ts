import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('design/css-filter-from-color', {
  searching: 'Searching for a filter…',
  resultTitle: 'Filter',
  color: 'Color to turn the icon into',
  attempt: 'Attempt',
  attemptHelp:
    'Each number starts the search from different places. Try another if the match is not close enough.',
  fromAnyColor: 'Icon is not black',
  fromAnyColorHelp: 'Adds brightness(0) first, which turns any color black before recoloring.',
  accuracy: 'Accuracy',
  difference: 'Difference',
  differenceHint: 'OKLab distance × 100. Under 2 is hard to see.',
  produces: 'Predicted color',
  cssTitle: 'CSS',
  exact: 'Indistinguishable from the target',
  veryClose: 'Very close to the target',
  close: 'Close, but a careful eye may see it',
  off: 'Noticeably different',
  tryAgain: 'This match is not exact. Try a few other attempt numbers; some colors take several.',
  blackNote:
    'The filter recolors black pixels, so use it on a black icon. Transparent parts stay transparent.',
  anyColorNote:
    'brightness(0) first makes every pixel black, so the icon can start as any color. Shading inside the icon is lost.',
  summary: (hex: string, score: string) => `Filter for ${hex}, ${score}% accurate`,
  targetSwatch: (hex: string) => `Target color ${hex}`,
  filteredSwatch: 'A black square with the filter applied, as this browser draws it',
  target: 'Target',
  filtered: 'Black with the filter',
});
