import { formatNumber } from '@/lib/format';
import { defineStrings, plural } from '@/lib/strings';

export const s = defineStrings('calc/random-team-generator', {
  noun: 'set of teams',
  nounPlural: 'sets of teams',
  names: 'Names',
  namesHelp: 'One per line, or separated by commas. Blank entries are ignored.',
  sampleNames:
    'Alex\nPriya\nSam\nJordan\nMei\nTomás\nAyo\nLena\nKenji\nFatima\nNoah\nZoë\nRavi\nSofia',
  splitOn: 'Split names on',
  lines: 'New lines',
  commas: 'Commas',
  by: 'Make',
  byTeams: 'A number of teams',
  bySize: 'Teams of a size',
  teams: 'Number of teams',
  size: 'People per team',
  sizeHelp:
    'No team is larger than this. When the names do not divide evenly, teams are kept as even as possible, so they may be smaller.',
  layout: 'Show teams as',
  blocks: 'Lists',
  oneLineEach: 'One line each',
  merge: 'Merge duplicates',
  mergeHelp: 'Names that differ only in letter case or accent encoding count as one person.',
  teamName: (number: number) => `Team ${number}`,
  teamHeading: (name: string, size: number) =>
    `${name} (${plural(size, { one: `${formatNumber(size)} person`, other: `${formatNumber(size)} people` })})`,
  teamLine: (name: string, members: string) => `${name}: ${members}`,
  memberSeparator: ', ',
  noNames: 'Add at least two names to split into teams.',
  tooMany: (max: string) =>
    `That is more than ${max} names. Split the list and make teams in parts.`,
  badTeams: 'Choose the number of teams as a whole number, 2 or more.',
  badSize: 'Choose the team size as a whole number, 1 or more.',
  moreTeamsThanPeople: (teams: string, people: string) =>
    `You asked for ${teams} teams but there are only ${people} names. Choose fewer teams.`,
  allInOneTeam: (people: string) =>
    `With that team size all ${people} names land in one team. Choose a smaller size.`,
  evenSummary: (people: string, teams: string, size: string) =>
    `${people} names split at random into ${teams} teams of ${size}.`,
  unevenSummary: (people: string, teams: string, small: string, large: string) =>
    `${people} names split at random into ${teams} teams of ${small} or ${large}. Sizes never differ by more than one.`,
});
