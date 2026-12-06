import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  countDuplicates,
  groupRows,
  isBlankKey,
  normalizeCell,
  resolveKeyColumns,
  rowKey,
} from './index';

const exact = { caseSensitive: true, trim: false };
const loose = { caseSensitive: false, trim: true };

describe('resolveKeyColumns', () => {
  const headers = ['id', 'City, state', 'Name'];

  it('reads names and positions in order without repeats', () => {
    expect(resolveKeyColumns('name, #1, id', headers)).toEqual([2, 0]);
    expect(resolveKeyColumns('"City, state"', headers)).toEqual([1]);
  });

  it('refuses an empty list', () => {
    expect(() => resolveKeyColumns(' , ', headers)).toThrow('Name at least one key column.');
    expect(() => resolveKeyColumns('', headers)).toThrow(ToolError);
  });

  it('refuses a column the table does not have', () => {
    expect(() => resolveKeyColumns('email', headers)).toThrow('There is no column called “email”.');
    expect(() => resolveKeyColumns('#9', headers)).toThrow(/Column #9 does not exist/);
  });
});

describe('normalizeCell and rowKey', () => {
  it('trims and folds case only when asked', () => {
    expect(normalizeCell('  Ünïcode ', exact)).toBe('  Ünïcode ');
    expect(normalizeCell('  Ünïcode ', loose)).toBe('ünïcode');
  });

  it('keeps composite keys apart whatever the cells hold', () => {
    const a = rowKey(['a,b', 'c'], [0, 1], exact);
    const b = rowKey(['a', 'b,c'], [0, 1], exact);
    const c = rowKey(['a"', '"b'], [0, 1], exact);
    expect(new Set([a, b, c]).size).toBe(3);
    expect(rowKey(['x', 'y'], [1, 0], exact)).toBe(JSON.stringify(['y', 'x']));
  });

  it('treats a missing cell as empty', () => {
    expect(rowKey(['only'], [3], exact)).toBe('');
    expect(isBlankKey(['  ', ''], [0, 1], loose)).toBe(true);
    expect(isBlankKey(['  ', ''], [0, 1], exact)).toBe(false);
  });
});

describe('groupRows', () => {
  it('groups in first-seen order and counts duplicates', () => {
    const rows = [['b'], ['a'], ['B '], ['__proto__'], ['a'], ['😀']];
    const groups = groupRows(rows, [0], loose);
    expect([...groups.entries()]).toEqual([
      ['b', [0, 2]],
      ['a', [1, 4]],
      ['__proto__', [3]],
      ['😀', [5]],
    ]);
    expect(countDuplicates(groups)).toEqual({ keys: 2, rows: 4 });
  });

  it('handles an empty table and a large one', () => {
    expect(groupRows([], [0], exact).size).toBe(0);
    const rows = Array.from({ length: 200_000 }, (_, i) => [String(i % 1000), 'x']);
    const groups = groupRows(rows, [0], exact);
    expect(groups.size).toBe(1000);
    expect(groups.get('999')).toHaveLength(200);
  });
});
