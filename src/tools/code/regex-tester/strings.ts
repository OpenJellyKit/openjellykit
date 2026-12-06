import { defineStrings } from '@/lib/strings';

export const s = defineStrings('code/regex-tester', {
  pattern: 'Pattern',
  globalG: 'Global (g)',
  ignoreCaseI: 'Ignore case (i)',
  multilineM: 'Multiline (m)',
  dotMatchesNewlineS: 'Dot matches newline (s)',
  unicodeU: 'Unicode (u)',
  contactsForTheLisbon:
    'Contacts for the Lisbon office:\n  Avery Okafor <avery.okafor@example.com>\n  Support desk: help+billing@support.example.org\n  Old address (do not use): not-an-email@\n  Facilities: facilities@lisbon-office.example.com',
  testText: 'Test text',
  textToSearch: 'Text to search',
  matches: 'Matches',
  enterSomeTestText: 'Enter some test text to see what the pattern matches.',
  thisPatternTookToo: 'This pattern took too long and was stopped.',
  nestedOrOverlappingQuantifiers:
    'Nested or overlapping quantifiers can make matching take exponential time.',
  enterAPatternToTest: 'Enter a pattern to test.',
  thatPatternIsNot: 'That pattern is not a valid regular expression.',
  noMatches: 'No matches.',
  text: 'Text',
  moreThanMatchesShowingThe: (count: number) =>
    `More than ${count} matches. Showing the first ${count}.`,
  withFlags: (count: number, value: string, flags: string) =>
    `${count} ${value} with flags "${flags}".`,
  match: 'match',
  matches2: 'matches',
  matchesInContext: 'Matches in context',
  first200Matches: 'First 200 matches',
  position: 'Position',
  match2: 'Match',
  groups: 'Groups',
});
