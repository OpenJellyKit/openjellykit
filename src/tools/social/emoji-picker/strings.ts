import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('social/emoji-picker', {
  pickTitle: 'Emoji',
  search: 'Search emoji',
  searchPlaceholder: 'A name, a word or a code point: cat, hearts, 1F600',
  skinTone: 'Skin tone',
  toneDefault: 'Default (yellow)',
  toneLight: 'Light',
  toneMediumLight: 'Medium-light',
  toneMedium: 'Medium',
  toneMediumDark: 'Medium-dark',
  toneDark: 'Dark',
  hideMissing: 'Hide emoji this device cannot show',
  groups: 'Emoji groups',
  groupSmileys: 'Smileys and emotion',
  groupPeople: 'People and body',
  groupAnimals: 'Animals and nature',
  groupFood: 'Food and drink',
  groupTravel: 'Travel and places',
  groupActivities: 'Activities',
  groupObjects: 'Objects',
  groupSymbols: 'Symbols',
  groupFlags: 'Flags',
  gridLabel: (what: string) => `Emoji: ${what}`,
  searchResults: 'search results',
  keyboardHelp:
    'Arrow keys move between emoji, Home and End jump to the first and the last, Page Up and Page Down move several rows. Enter or Space chooses the emoji.',
  emojiLabel: (name: string, missing: boolean) =>
    missing ? `${name} (this device may not show it)` : name,
  missingMark: 'This device may not show this emoji',
  loadingTitle: 'Loading the emoji list',
  loadingText: 'About 30 KB, loaded once for this visit.',
  idleTitle: 'Choose a group or start typing',
  idleText: 'The emoji list loads as soon as you start.',
  loadFailed: 'The emoji list could not be loaded. Check the connection and reload the page.',
  shownCount: (count: number) => pluralize(count, 'emoji', 'emoji'),
  missingCount: (count: number) =>
    count === 1
      ? '1 of them may not show on this device.'
      : `${count} of them may not show on this device.`,
  hiddenCount: (count: number) =>
    count === 1
      ? '1 more is hidden because this device cannot show it.'
      : `${count} more are hidden because this device cannot show them.`,
  matches: (count: number, query: string) =>
    count === 1 ? `1 emoji matches “${query}”.` : `${count} emoji match “${query}”.`,
  noMatches: (query: string) =>
    `No emoji match “${query}”. Try a shorter word or another name for it.`,
  allHidden:
    'Every emoji here is hidden because this device cannot show it. Turn off the option above to list them anyway.',
  noColourFont:
    'This device drew none of these emoji as colour pictures, so it may have no emoji font. The names and codes are still right, and the emoji show wherever you paste them on a device that has one.',
  noCanvas:
    'This browser would not let the page measure which emoji it can draw, so none are marked as missing.',
  emptyDetailTitle: 'No emoji chosen yet',
  emptyDetailText: 'Choose one to see its codes, its name and its version, ready to copy.',
  chosen: (name: string) => `Chosen: ${name}.`,
  details: 'Details',
  copyEmoji: 'Copy emoji',
  emojiWhat: 'emoji',
  addToText: 'Add to text',
  detailMissing:
    'This device did not draw this emoji as one colour picture, so here it may show as a box or as separate pieces. Copying it still copies the right characters.',
  rowEmoji: 'Emoji',
  rowName: 'Name',
  rowCodePoints: 'Code points',
  rowHtml: 'HTML',
  rowCss: 'CSS escape',
  rowJs: 'JavaScript',
  rowJson: 'JSON (UTF-16)',
  rowUtf8: 'UTF-8 bytes',
  rowSlug: 'Name slug',
  slugHint:
    'Made from the name in the emoji data. It is not a chat shortcode: each app keeps its own list of those.',
  rowGroup: 'Group',
  rowVersion: 'Emoji version',
  rowToneVersion: 'Skin tones since',
  versionValue: (version: string) => `Emoji ${version}`,
  codePointCount: (count: number) => pluralize(count, 'code point'),
  textLabel: 'Your text',
  textHint: 'Emoji you add collect here, ready to copy. Nothing is kept after you leave the page.',
  textWhat: 'text',
  copyText: 'Copy text',
  clearText: 'Clear',
});
