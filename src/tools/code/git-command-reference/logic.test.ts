import { describe, expect, it } from 'vitest';
import { COMMANDS, GROUPS } from './commands';
import { groupCommands, groupOpen, searchCommands } from './logic';

const found = (query: string, group?: Parameters<typeof searchCommands>[1]) =>
  searchCommands(query, group).map((entry) => entry.command);

describe('searchCommands', () => {
  it('returns everything for an empty query', () => {
    expect(searchCommands('')).toHaveLength(COMMANDS.length);
    expect(searchCommands('   \t')).toHaveLength(COMMANDS.length);
  });

  it('finds commands by their own text', () => {
    expect(found('stash pop')).toEqual(['git stash pop']);
    expect(found('force-with-lease')).toEqual(['git push --force-with-lease']);
    expect(found('GIT BLAME')).toEqual(['git blame <file>']);
  });

  it('finds commands by what they do', () => {
    expect(found('rename branch')).toContain('git branch -m <new-name>');
    expect(found('unstage')).toContain('git restore --staged <file>');
    expect(found('last commit')).toEqual(
      expect.arrayContaining(['git commit --amend', 'git reset --soft HEAD~1']),
    );
  });

  it('matches through synonyms', () => {
    expect(found('delete untracked')).toContain('git clean -fd');
    expect(found('remove branch')).toEqual(
      expect.arrayContaining(['git branch -d <branch>', 'git push origin --delete <branch>']),
    );
    expect(found('shelve')).toContain('git stash push -m "<note>"');
  });

  it('limits to a group', () => {
    const undo = searchCommands('', 'undo');
    expect(undo.length).toBeGreaterThan(5);
    expect(undo.every((entry) => entry.group === 'undo')).toBe(true);
    expect(found('stash', 'branch')).toEqual([]);
  });

  it('finds nothing for nonsense, Unicode or hostile input', () => {
    expect(found('zzzz')).toEqual([]);
    expect(found('коммит 🚀')).toEqual([]);
    expect(found('__proto__')).toEqual([]);
    expect(found('constructor')).toEqual([]);
    expect(found('(?:')).toEqual([]);
    expect(found('uncommit')).toContain('git reset --soft HEAD~1');
  });

  it('copes with a very long query', () => {
    expect(found('git '.repeat(10_000))).toHaveLength(COMMANDS.length);
    expect(found('x'.repeat(100_000))).toEqual([]);
  });
});

describe('catalogue', () => {
  it('has unique commands, a summary for each, and every group used', () => {
    const commands = COMMANDS.map((entry) => entry.command);
    expect(new Set(commands).size).toBe(commands.length);
    for (const entry of COMMANDS) {
      expect(entry.command.startsWith('git ')).toBe(true);
      expect(entry.summary.length).toBeGreaterThan(10);
    }
    for (const group of GROUPS) {
      expect(
        COMMANDS.some((entry) => entry.group === group.id),
        group.id,
      ).toBe(true);
    }
  });

  it('marks the commands that lose work', () => {
    const destructive = COMMANDS.filter((entry) => entry.caution === 'destructive').map(
      (entry) => entry.command,
    );
    expect(destructive).toEqual(
      expect.arrayContaining(['git reset --hard HEAD~1', 'git clean -fd', 'git restore <file>']),
    );
    // A hard reset also throws away uncommitted changes, wherever it appears.
    for (const entry of COMMANDS.filter((item) => item.command.includes('reset --hard'))) {
      expect(entry.caution, entry.command).toBe('destructive');
    }
    expect(
      COMMANDS.find((entry) => entry.command === 'git revert <commit>')?.caution,
    ).toBeUndefined();
  });
});

describe('groupCommands', () => {
  it('keeps catalogue order and drops empty groups', () => {
    const groups = groupCommands(searchCommands('stash'));
    expect(groups.map((group) => group.id)).toEqual(['stash']);
    expect(groupCommands(COMMANDS).map((group) => group.id)).toEqual(
      GROUPS.map((group) => group.id),
    );
    expect(groupCommands([])).toEqual([]);
  });
});

describe('groupOpen', () => {
  it('opens only the first group of the full list', () => {
    expect([0, 1, 2, 8].map((index) => groupOpen(index, false))).toEqual([
      true,
      false,
      false,
      false,
    ]);
  });

  it('opens every group while a search or a task narrows the list', () => {
    expect([0, 1, 8].map((index) => groupOpen(index, true))).toEqual([true, true, true]);
  });

  it('keeps what the person chose over either default', () => {
    expect(groupOpen(0, false, false)).toBe(false);
    expect(groupOpen(3, false, true)).toBe(true);
    expect(groupOpen(3, true, false)).toBe(false);
  });
});
