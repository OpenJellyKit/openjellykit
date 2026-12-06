import { defineStrings } from '@/lib/strings';

export const s = defineStrings('text/text-diff', {
  compareBy: 'Compare by',
  lines: 'Lines',
  words: 'Words',
  characters: 'Characters',
  ignoreCase: 'Ignore case',
  ignoreWhitespaceChanges: 'Ignore whitespace changes',
  sampleOriginal:
    'Release checklist\n\n1. Update the changelog\n2. Run the full test suite\n3. Tag the release\n4. Publish to the registry\n5. Announce in the team channel',
  sampleChanged:
    'Release checklist\n\n1. Update the changelog and version number\n2. Run the full test suite\n3. Build the documentation\n4. Tag the release\n5. Publish to the registry',
  loadSampleTexts: 'Load sample texts',
  swapOriginalAndChanged: 'Swap original and changed',
  clearBothTexts: 'Clear both texts',
  original: 'Original',
  originalText: 'Original text',
  pasteTheOriginalVersion: 'Paste the original version',
  changed: 'Changed',
  changedText: 'Changed text',
  pasteTheNewVersion: 'Paste the new version',
  differences: 'Differences',
  nothingToCompareYet: 'Nothing to compare yet',
  pasteATextOn: 'Paste a text on each side and the differences appear here.',
  theTwoTextsAre: 'The two texts are identical with the current settings.',
  addedRemovedUnchanged: (added: string, removed: string, unchanged: string) =>
    `${added} added, ${removed} removed, ${unchanged} unchanged.`,
  changes: 'Changes',
  unifiedDiff: 'Unified diff',
  comparingTheTexts: 'Comparing the texts',
  comparing: 'Comparing…',
  onlySpacingDiffers: (units: string) =>
    `No ${units} were added or removed. Only spacing, punctuation or symbols differ.`,
  tooDifferentLines: 'These texts differ in too many places to line up. Compare shorter sections.',
  tooDifferentWords:
    'These texts differ in too many places to line up word by word. Compare by lines, or compare shorter sections.',
  tooDifferentChars:
    'These texts differ in too many places to line up character by character. Compare by words or lines, or compare shorter sections.',
});
