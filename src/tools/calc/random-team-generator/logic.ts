import { secureRandomBelow, shuffle, type RandomBelow } from '@/engines/random-draw';
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import { s } from './strings';

export const MAX_NAMES = 10_000;
export const MAX_TEXT = 200_000;

export type TeamOptions = {
  names: string;
  splitOn: 'lines' | 'commas';
  by: 'teams' | 'size';
  teams: number;
  size: number;
  layout: 'blocks' | 'lines';
  merge: boolean;
};

/** The names as written, trimmed, blanks dropped; duplicates merged when asked. */
export function parseNames(
  text: string,
  splitOn: TeamOptions['splitOn'],
  merge: boolean,
): string[] {
  const parts = text.split(splitOn === 'lines' ? /\r\n|\r|\n/ : /,|\r\n|\r|\n/);
  const names: string[] = [];
  const seen = new Set<string>();
  for (const part of parts) {
    const name = part.trim();
    if (!name) continue;
    if (merge) {
      // Compared on a normalised form so "Zoë" typed two ways counts once.
      const key = name.normalize('NFC').toLocaleLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
    }
    names.push(name);
  }
  if (names.length < 2) throw new ToolError(s.noNames);
  if (names.length > MAX_NAMES) throw new ToolError(s.tooMany(formatNumber(MAX_NAMES)));
  return names;
}

/** How many teams the options ask for, given how many people there are. */
export function teamCount(options: Pick<TeamOptions, 'by' | 'teams' | 'size'>, people: number) {
  if (options.by === 'teams') {
    const { teams } = options;
    if (!Number.isInteger(teams) || teams < 2) throw new ToolError(s.badTeams);
    if (teams > people) {
      throw new ToolError(s.moreTeamsThanPeople(formatNumber(teams), formatNumber(people)));
    }
    return teams;
  }
  const { size } = options;
  if (!Number.isInteger(size) || size < 1) throw new ToolError(s.badSize);
  const teams = Math.ceil(people / size);
  if (teams < 2) throw new ToolError(s.allInOneTeam(formatNumber(people)));
  return teams;
}

/**
 * Sizes as even as they can be: they differ by at most one and add up to
 * `people`. The larger teams come first.
 */
export function teamSizes(people: number, teams: number): number[] {
  const small = Math.floor(people / teams);
  const extra = people % teams;
  return Array.from({ length: teams }, (_, index) => small + (index < extra ? 1 : 0));
}

/**
 * Shuffles the whole list, then cuts it into consecutive runs of the planned
 * sizes. Every arrangement of people into teams of those sizes is equally likely.
 */
export function makeTeams(
  options: TeamOptions,
  random: RandomBelow = secureRandomBelow,
): string[][] {
  const names = parseNames(options.names, options.splitOn, options.merge);
  const sizes = teamSizes(names.length, teamCount(options, names.length));
  const order = shuffle(names, random);
  const teams: string[][] = [];
  let start = 0;
  for (const size of sizes) {
    teams.push(order.slice(start, start + size));
    start += size;
  }
  return teams;
}

export function formatTeams(teams: readonly (readonly string[])[], layout: TeamOptions['layout']) {
  if (layout === 'lines') {
    return teams
      .map((members, index) => s.teamLine(s.teamName(index + 1), members.join(s.memberSeparator)))
      .join('\n');
  }
  return teams
    .map((members, index) =>
      [s.teamHeading(s.teamName(index + 1), members.length), ...members].join('\n'),
    )
    .join('\n\n');
}

export function runTeams(options: TeamOptions, random: RandomBelow = secureRandomBelow): string {
  return formatTeams(makeTeams(options, random), options.layout);
}

/** One line on how the names were split, or null while the options are not valid. */
export function describeTeams(options: TeamOptions): string | null {
  try {
    const people = parseNames(options.names, options.splitOn, options.merge).length;
    const sizes = teamSizes(people, teamCount(options, people));
    const large = sizes[0] ?? 0;
    const small = sizes[sizes.length - 1] ?? 0;
    return small === large
      ? s.evenSummary(formatNumber(people), formatNumber(sizes.length), formatNumber(large))
      : s.unevenSummary(
          formatNumber(people),
          formatNumber(sizes.length),
          formatNumber(small),
          formatNumber(large),
        );
  } catch {
    return null;
  }
}
