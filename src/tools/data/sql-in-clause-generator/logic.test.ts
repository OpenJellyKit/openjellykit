import { describe, expect, it } from 'vitest';
import { buildInClause, splitValues, type InClauseOptions } from './logic';

const base: InClauseOptions = {
  dialect: 'postgres',
  split: 'auto',
  quote: 'auto',
  unwrap: true,
  dedupe: true,
  sort: false,
  column: '',
  chunk: 0,
  perLine: false,
};

const run = (text: string, options: Partial<InClauseOptions> = {}) =>
  buildInClause(text, { ...base, ...options });

describe('splitValues', () => {
  it('splits lines, or commas on a single line, by default', () => {
    expect(splitValues('a, b\nc', 'auto', false)).toEqual(['a, b', 'c']);
    expect(splitValues(' a , b ,c ', 'auto', false)).toEqual(['a', 'b', 'c']);
    expect(splitValues('a b\r\nc', 'whitespace', false)).toEqual(['a', 'b', 'c']);
    expect(splitValues('a,b\nc', 'commas', false)).toEqual(['a', 'b', 'c']);
    expect(splitValues('a,b\n\n  \nc', 'lines', false)).toEqual(['a,b', 'c']);
  });

  it('removes quotes already around values, un-doubling inner ones', () => {
    expect(splitValues(`'it''s'\n"x"\n'`, 'lines', true)).toEqual(["it's", 'x', "'"]);
    expect(splitValues(`'a'`, 'lines', false)).toEqual(["'a'"]);
  });
});

describe('buildInClause', () => {
  it('quotes text, escapes quotes and removes duplicates (a known answer)', () => {
    const result = run("ORD-1\nORD-2\nORD-1\nO'HARE");
    expect(result.output).toBe("IN ('ORD-1', 'ORD-2', 'O''HARE')");
    expect(result.summary).toBe('3 values in the list. 1 duplicate removed.');
  });

  it('leaves numbers bare when every value is one, and can quote them anyway', () => {
    expect(run('3, +1, 2, 1').output).toBe('IN (3, 1, 2)');
    expect(run('3, 1', { quote: 'text' }).output).toBe("IN ('3', '1')");
    expect(run('007, 8').output).toBe("IN ('007', '8')");
  });

  it('sorts numbers numerically and text naturally', () => {
    expect(run('10,9,100', { sort: true }).output).toBe('IN (9, 10, 100)');
    expect(run('b10,b9,a', { sort: true }).output).toBe("IN ('a', 'b9', 'b10')");
  });

  it('sorts ids longer than a float holds exactly', () => {
    expect(run('9007199254740993, 9007199254740992, -5, 2.5', { sort: true }).output).toBe(
      'IN (-5, 2.5, 9007199254740992, 9007199254740993)',
    );
  });

  it('keeps duplicates when asked', () => {
    expect(run('a,a', { dedupe: false }).output).toBe("IN ('a', 'a')");
  });

  it('prefixes a column and joins chunks with OR', () => {
    expect(run('1,2,3', { column: 'o.id' }).output).toBe('o.id IN (1, 2, 3)');
    const chunked = run('1,2,3,4,5', { column: 'id', chunk: 2 });
    expect(chunked.output).toBe('(id IN (1, 2)\n  OR id IN (3, 4)\n  OR id IN (5))');
    expect(chunked.summary).toBe('5 values in the list. Split into 3 lists.');
    expect(run('1,2,3', { chunk: 2 }).output).toBe('IN (1, 2)\n\nIN (3)');
  });

  it('writes one value per line', () => {
    expect(run('a,b', { perLine: true }).output).toBe("IN (\n  'a',\n  'b'\n)");
  });

  it('follows the dialect for text', () => {
    expect(run('a\\b', { dialect: 'mysql' }).output).toBe("IN ('a\\\\b')");
    expect(run('Zoë 😀', { dialect: 'sqlserver' }).output).toBe("IN (N'Zoë 😀')");
  });

  it('refuses a list of nothing', () => {
    expect(() => run(' , , ')).toThrow('There are no values in the list.');
    expect(() => run('\n \n ""')).toThrow('There are no values in the list.');
  });

  it('handles a large list quickly', () => {
    const text = Array.from({ length: 200000 }, (_, i) => String(i % 50000)).join('\n');
    const result = run(text, { chunk: 1000, column: 'id' });
    expect(result.values).toBe(50000);
    expect(result.summary).toContain('150,000 duplicates removed');
  });
});
