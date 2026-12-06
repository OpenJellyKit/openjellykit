import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { describeParseError, processSql, savingsSummary } from './logic';
import { minifySql } from './minify';
import type { Options } from './options';

const format: Options = {
  mode: 'format',
  dialect: 'postgresql',
  keywordCase: 'upper',
  indent: '2',
  keepHints: true,
};
const minify: Options = { ...format, mode: 'minify' };

async function failure(promise: Promise<unknown>): Promise<ToolError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ToolError) return error;
    throw error;
  }
  throw new Error('expected a ToolError');
}

function caught(run: () => unknown): ToolError {
  try {
    run();
  } catch (error) {
    if (error instanceof ToolError) return error;
    throw error;
  }
  throw new Error('expected a ToolError');
}

describe('format mode', () => {
  it('puts clauses on their own lines and upper-cases keywords', async () => {
    const { output } = await processSql("select a,b from t where x='1' and y=2", format);
    expect(output).toBe("SELECT\n  a,\n  b\nFROM\n  t\nWHERE\n  x = '1'\n  AND y = 2");
  });

  it('can lower-case or keep keywords, and indent with four spaces or tabs', async () => {
    expect((await processSql('SELECT a FROM t', { ...format, keywordCase: 'lower' })).output).toBe(
      'select\n  a\nfrom\n  t',
    );
    expect(
      (await processSql('Select a From t', { ...format, keywordCase: 'preserve', indent: '4' }))
        .output,
    ).toBe('Select\n    a\nFrom\n    t');
    expect((await processSql('select a from t', { ...format, indent: 'tab' })).output).toBe(
      'SELECT\n\ta\nFROM\n\tt',
    );
  });

  it('understands dialect-specific syntax', async () => {
    expect(
      (
        await processSql('select [order id] from t where a = @x', {
          ...format,
          dialect: 'transactsql',
        })
      ).output,
    ).toBe('SELECT\n  [order id]\nFROM\n  t\nWHERE\n  a = @x');
    expect(
      (await processSql('select `name` from users', { ...format, dialect: 'mysql' })).output,
    ).toBe('SELECT\n  `name`\nFROM\n  users');
  });

  it('keeps strings and Unicode untouched', async () => {
    const { output } = await processSql("select 'Grüße 🎉 日本' as greeting", format);
    expect(output).toBe("SELECT\n  'Grüße 🎉 日本' AS greeting");
  });

  it('reports where a query cannot be parsed', async () => {
    const error = await failure(processSql("select 'abc", format));
    expect(error.message).toBe('This SQL could not be formatted.');
    expect(error.detail).toBe("Line 1, column 8: unexpected “'abc”.");
  });

  it('suggests choosing a dialect when standard SQL rejects a query', async () => {
    const error = await failure(
      processSql('select a from t where a = @x', { ...format, dialect: 'sql' }),
    );
    expect(error.detail).toBe(
      'Line 1, column 27: unexpected “@x”. If the query is valid, choose the dialect your database uses.',
    );
  });

  it('gives nothing for blank input', async () => {
    expect(await processSql('  \n', format)).toEqual({ output: '' });
  });
});

describe('describeParseError', () => {
  it('reads an end-of-input error', () => {
    const error = describeParseError(
      'Parse error at token: «EOF» at line 1 column 10\nUnexpected EOF token',
      'postgresql',
    );
    expect(error.detail).toBe('Line 1, column 10: the query ends before it is complete.');
  });
});

describe('minify mode', () => {
  it('collapses a query onto one line, removing comments', async () => {
    const result = await processSql(
      "-- revenue\nselect a ,  b\nfrom t   /* note */\nwhere x = 'a  --  b' -- trailing\n  and y in ( 1 , 2 ) ;\n",
      minify,
    );
    expect(result.output).toBe("select a,b from t where x = 'a  --  b' and y in (1,2);");
    expect(result.summary).toMatch(/smaller\.$/);
  });

  it('keeps whitespace and comment markers inside strings and quoted names', () => {
    expect(minifySql(`select "a  b", 'it''s  -- not a comment' from t`, 'sql', true)).toBe(
      `select "a  b",'it''s  -- not a comment' from t`,
    );
  });

  it('keeps optimizer hints when asked', () => {
    expect(minifySql('select /*+ INDEX(t i) */ a from t', 'plsql', true)).toBe(
      'select /*+ INDEX(t i) */ a from t',
    );
    expect(minifySql('select /*+ INDEX(t i) */ a from t', 'plsql', false)).toBe('select a from t');
  });

  it('never joins two minus signs into a comment', () => {
    expect(minifySql('select 1 - -1', 'sql', true)).toBe('select 1 - -1');
  });

  it('follows MySQL rules: # comments, backslash escapes, -- needs a space', () => {
    expect(minifySql("select 'a\\' # b', `x  y` # comment\nfrom t", 'mysql', true)).toBe(
      "select 'a\\' # b',`x  y` from t",
    );
    expect(minifySql('select 1--1', 'mysql', true)).toBe('select 1--1');
    expect(minifySql('select 1 -- c\n', 'mysql', true)).toBe('select 1');
  });

  it('follows PostgreSQL rules: dollar quoting, nested comments, E strings', () => {
    const fn =
      'create function f() returns int as $body$\n  select 1;  -- kept\n$body$ language sql';
    expect(minifySql(fn, 'postgresql', true)).toBe(
      'create function f() returns int as $body$\n  select 1;  -- kept\n$body$ language sql',
    );
    expect(minifySql('select /* a /* b */ c */ 1', 'postgresql', true)).toBe('select 1');
    expect(minifySql("select E'it\\'s  ok', $1", 'postgresql', true)).toBe(
      "select E'it\\'s  ok',$1",
    );
  });

  it('keeps T-SQL brackets and GO batch separators', () => {
    expect(minifySql('select [a  b]\nfrom t\nGO\nselect 2\ngo 3\n', 'transactsql', true)).toBe(
      'select [a  b] from t\nGO\nselect 2\ngo 3',
    );
  });

  it('keeps BigQuery triple-quoted strings and Oracle q-quoting', () => {
    expect(minifySql("select '''a\n  'b'\n'''  as x", 'bigquery', true)).toBe(
      "select '''a\n  'b'\n''' as x",
    );
    expect(minifySql("select q'[it's  here]'  from dual", 'plsql', true)).toBe(
      "select q'[it's  here]' from dual",
    );
  });

  it('removes Snowflake // comments instead of folding the query into them', () => {
    expect(minifySql('select 1 // one\nfrom t', 'snowflake', true)).toBe('select 1 from t');
    expect(minifySql('select 7 // 2', 'duckdb', true)).toBe('select 7 // 2');
  });

  it('keeps MySQL DELIMITER and psql backslash commands on their own lines', () => {
    expect(
      minifySql(
        'DELIMITER //\ncreate procedure p() begin select 1; end //\nDELIMITER ;',
        'mysql',
        true,
      ),
    ).toBe('DELIMITER //\ncreate procedure p() begin select 1;end //\nDELIMITER ;');
    expect(minifySql('\\c mydb\nselect 1;', 'postgresql', true)).toBe('\\c mydb\nselect 1;');
  });

  it('refuses unclosed strings and comments instead of losing text', () => {
    expect(caught(() => minifySql("select 'abc\nfrom t", 'sql', true)).message).toBe(
      'The quoted text that starts on line 1 is never closed.',
    );
    expect(caught(() => minifySql('select 1\n/* open', 'sql', true)).message).toBe(
      'The comment that starts on line 2 is never closed.',
    );
    expect(caught(() => minifySql('select $$ open', 'postgresql', true)).message).toBe(
      'The quoted text that starts on line 1 is never closed.',
    );
  });

  it('handles Unicode names and a large script', () => {
    expect(minifySql('select  名前 ,  émoji_🎉\nfrom   tbl', 'sql', true)).toBe(
      'select 名前,émoji_🎉 from tbl',
    );
    const big = "insert into t (a, b)\n  values (1, 'x');\n".repeat(50000);
    const started = Date.now();
    const output = minifySql(big, 'postgresql', true);
    expect(Date.now() - started).toBeLessThan(3000);
    expect(output.startsWith("insert into t (a,b) values (1,'x');insert")).toBe(true);
  });

  it('gives nothing for blank input', async () => {
    expect(await processSql('', minify)).toEqual({ output: '' });
  });
});

describe('savingsSummary', () => {
  it('describes a saving', () => {
    expect(savingsSummary(200, 150)).toBe('200 B down to 150 B: 25% smaller.');
  });
});
