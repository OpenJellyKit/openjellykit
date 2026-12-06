import { describe, expect, it } from 'vitest';
import type { RandomBelow } from '@/engines/random-draw';
import { ToolError } from '@/lib/errors';
import {
  describeTeams,
  formatTeams,
  makeTeams,
  parseNames,
  runTeams,
  teamCount,
  teamSizes,
  type TeamOptions,
} from './logic';
import { s } from './strings';

const base: TeamOptions = {
  names: 'Alex\nPriya\nSam\nJordan\nMei\nTomás',
  splitOn: 'lines',
  by: 'teams',
  teams: 2,
  size: 3,
  layout: 'blocks',
  merge: false,
};

/** Leaves the list in its written order. */
const keep: RandomBelow = () => 0;

describe('parseNames', () => {
  it('trims, drops blanks and accepts any line ending', () => {
    expect(parseNames('  a \r\n\r\nb\rc\n\n  \n', 'lines', false)).toEqual(['a', 'b', 'c']);
  });

  it('splits on commas only when asked', () => {
    expect(parseNames('Ann, Bo,,Cy\nDee', 'commas', false)).toEqual(['Ann', 'Bo', 'Cy', 'Dee']);
    expect(parseNames('Smith, Jane\nDoe, John', 'lines', false)).toEqual([
      'Smith, Jane',
      'Doe, John',
    ]);
  });

  it('merges duplicates across case and Unicode forms only when asked', () => {
    const text = 'Zoë\nZOË\nZoë\n李雷\n李雷\n🦊';
    expect(parseNames(text, 'lines', false)).toHaveLength(6);
    expect(parseNames(text, 'lines', true)).toEqual(['Zoë', '李雷', '🦊']);
  });

  it('needs at least two names and at most 10,000', () => {
    for (const text of ['', '  \n\n ', 'Solo', ',,,Solo,,']) {
      expect(() => parseNames(text, 'commas', false)).toThrow(ToolError);
      expect(() => parseNames(text, 'commas', false)).toThrow(s.noNames);
    }
    const names = Array.from({ length: 10_001 }, (_, i) => `n${i}`);
    expect(() => parseNames(names.join('\n'), 'lines', false)).toThrow(s.tooMany('10,000'));
    expect(parseNames(names.slice(1).join('\n'), 'lines', false)).toHaveLength(10_000);
  });
});

describe('teamSizes', () => {
  it('splits as evenly as possible, larger teams first', () => {
    expect(teamSizes(12, 3)).toEqual([4, 4, 4]);
    expect(teamSizes(10, 3)).toEqual([4, 3, 3]);
    expect(teamSizes(11, 4)).toEqual([3, 3, 3, 2]);
    expect(teamSizes(2, 2)).toEqual([1, 1]);
  });

  it('always adds up and never differs by more than one', () => {
    for (let people = 2; people <= 60; people++) {
      for (let teams = 2; teams <= people; teams++) {
        const sizes = teamSizes(people, teams);
        expect(sizes.reduce((a, b) => a + b, 0)).toBe(people);
        expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe('teamCount', () => {
  it('uses the number of teams as given', () => {
    expect(teamCount({ by: 'teams', teams: 3, size: 0 }, 10)).toBe(3);
    expect(teamCount({ by: 'teams', teams: 10, size: 0 }, 10)).toBe(10);
  });

  it('derives the number of teams from a size, never exceeding it', () => {
    expect(teamCount({ by: 'size', teams: 0, size: 4 }, 10)).toBe(3);
    expect(teamCount({ by: 'size', teams: 0, size: 5 }, 10)).toBe(2);
    expect(teamCount({ by: 'size', teams: 0, size: 1 }, 7)).toBe(7);
    for (let people = 2; people <= 40; people++) {
      for (let size = 1; size < people; size++) {
        const sizes = teamSizes(people, teamCount({ by: 'size', teams: 0, size }, people));
        expect(Math.max(...sizes)).toBeLessThanOrEqual(size);
      }
    }
  });

  it('refuses impossible requests with a message', () => {
    expect(() => teamCount({ by: 'teams', teams: 1, size: 0 }, 5)).toThrow(s.badTeams);
    expect(() => teamCount({ by: 'teams', teams: 2.5, size: 0 }, 5)).toThrow(s.badTeams);
    expect(() => teamCount({ by: 'teams', teams: Number.NaN, size: 0 }, 5)).toThrow(s.badTeams);
    expect(() => teamCount({ by: 'teams', teams: 6, size: 0 }, 5)).toThrow(
      s.moreTeamsThanPeople('6', '5'),
    );
    expect(() => teamCount({ by: 'size', teams: 0, size: 0 }, 5)).toThrow(s.badSize);
    expect(() => teamCount({ by: 'size', teams: 0, size: -2 }, 5)).toThrow(s.badSize);
    expect(() => teamCount({ by: 'size', teams: 0, size: 5 }, 5)).toThrow(s.allInOneTeam('5'));
    expect(() => teamCount({ by: 'size', teams: 0, size: 99 }, 5)).toThrow(s.allInOneTeam('5'));
  });
});

describe('makeTeams', () => {
  it('cuts the shuffled order into teams of the planned sizes', () => {
    expect(makeTeams(base, keep)).toEqual([
      ['Alex', 'Priya', 'Sam'],
      ['Jordan', 'Mei', 'Tomás'],
    ]);
    expect(makeTeams({ ...base, by: 'size', size: 4 }, keep)).toEqual([
      ['Alex', 'Priya', 'Sam'],
      ['Jordan', 'Mei', 'Tomás'],
    ]);
    expect(makeTeams({ ...base, teams: 4 }, keep)).toEqual([
      ['Alex', 'Priya'],
      ['Sam', 'Jordan'],
      ['Mei'],
      ['Tomás'],
    ]);
  });

  it('uses every name exactly once with the real generator', () => {
    const names = Array.from({ length: 1000 }, (_, i) => `Person ${i}`);
    const teams = makeTeams({ ...base, names: names.join('\n'), teams: 7 });
    expect(teams).toHaveLength(7);
    expect(
      teams
        .flat()
        .slice()
        .sort((a, b) => a.localeCompare(b)),
    ).toEqual(names.slice().sort((a, b) => a.localeCompare(b)));
    expect(teams.map((team) => team.length)).toEqual([143, 143, 143, 143, 143, 143, 142]);
  });

  it('puts each person on each team about equally often', () => {
    const counts = [0, 0, 0];
    const runs = 3000;
    for (let i = 0; i < runs; i++) {
      const teams = makeTeams({ ...base, teams: 3 });
      const index = teams.findIndex((team) => team.includes('Alex'));
      counts[index] = (counts[index] ?? 0) + 1;
    }
    for (const count of counts) expect(count / runs).toBeGreaterThan(0.28);
  });

  it('keeps names that look like object keys', () => {
    const teams = makeTeams({ ...base, names: '__proto__\nconstructor\ntoString\nAlex' }, keep);
    expect(teams.flat()).toEqual(['__proto__', 'constructor', 'toString', 'Alex']);
  });
});

describe('formatTeams', () => {
  const teams = [['Alex', '🦊'], ['李雷']];

  it('writes lists with a heading and a count', () => {
    expect(formatTeams(teams, 'blocks')).toBe(
      'Team 1 (2 people)\nAlex\n🦊\n\nTeam 2 (1 person)\n李雷',
    );
  });

  it('writes one line per team', () => {
    expect(formatTeams(teams, 'lines')).toBe('Team 1: Alex, 🦊\nTeam 2: 李雷');
  });

  it('runs end to end', () => {
    expect(runTeams({ ...base, layout: 'lines' }, keep)).toBe(
      'Team 1: Alex, Priya, Sam\nTeam 2: Jordan, Mei, Tomás',
    );
  });
});

describe('describeTeams', () => {
  it('describes even and uneven splits', () => {
    expect(describeTeams(base)).toBe(s.evenSummary('6', '2', '3'));
    expect(describeTeams({ ...base, teams: 4 })).toBe(s.unevenSummary('6', '4', '1', '2'));
  });

  it('is null while the options are invalid', () => {
    expect(describeTeams({ ...base, names: '' })).toBeNull();
    expect(describeTeams({ ...base, teams: 9 })).toBeNull();
  });
});
