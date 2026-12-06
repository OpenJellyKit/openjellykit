import { defineStrings } from '@/lib/strings';

export const s = defineStrings('calc/random-picker', {
  noun: 'result',
  nounPlural: 'results',
  entries: 'Entries',
  entriesHelp: 'One per line, or separated by commas. Blank entries are ignored.',
  sampleEntries: 'Alex\nPriya\nSam\nJordan\nMei\nTomás\nAyo\nLena',
  splitOn: 'Split entries on',
  lines: 'New lines',
  commas: 'Commas',
  mode: 'Do',
  pick: 'Pick winners',
  shuffle: 'Shuffle the list',
  count: 'How many winners',
  merge: 'Merge duplicates',
  mergeHelp: 'Off: an entry listed twice has twice the chance. On: every distinct entry has one.',
  numbered: 'Number the results',
  noEntries: 'Add at least one entry to pick from.',
  tooMany: (max: string) => `That is more than ${max} entries. Split the list and draw in parts.`,
  badCount: 'Choose how many winners as a whole number, 1 or more.',
  notEnough: (count: string, available: string) =>
    `You asked for ${count} winners but there are only ${available} entries.`,
  numberedLine: (position: number, entry: string) => `${position}. ${entry}`,
  pickedSummary: (count: string, available: string) =>
    `${count} picked from ${available} entries, each pick equally likely and never the same entry twice.`,
  shuffledSummary: (available: string) =>
    `${available} entries in a new order. Every order is equally likely.`,
});
