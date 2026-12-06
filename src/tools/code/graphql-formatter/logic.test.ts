import type * as Graphql from 'graphql';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { isToolError, type ToolError } from '@/lib/errors';
import { formatGraphql, MAX_TOKENS } from './logic';
import type { Options } from './options';
import { s } from './strings';

const format = (source: string, indent: Options['indent'] = '2') =>
  formatGraphql(source, { indent });

async function failure(source: string): Promise<ToolError> {
  try {
    await format(source);
  } catch (error) {
    if (isToolError(error)) return error;
    throw error;
  }
  throw new Error('expected a ToolError');
}

describe('formatting', () => {
  it('formats an operation with variables, arguments, aliases and fragments', async () => {
    const result = await format(
      'query Q($id: ID!, $n: Int = 5) { me: user(id: $id) { ...F friends(first: $n, filter: {active: true, tags: ["a", "b"]}) @include(if: true) { name } } } fragment F on User { id }',
    );
    expect(result.output).toBe(
      [
        'query Q($id: ID!, $n: Int = 5) {',
        '  me: user(id: $id) {',
        '    ...F',
        '    friends(first: $n, filter: { active: true, tags: ["a", "b"] })',
        '      @include(if: true) {',
        '      name',
        '    }',
        '  }',
        '}',
        'fragment F on User {',
        '  id',
        '}',
        '',
      ].join('\n'),
    );
    expect(result.summary).toBe(s.valid(`${s.operations(1)}, ${s.fragments(1)}`));
    expect(result.warnings).toEqual([]);
  });

  it('keeps # comments and descriptions', async () => {
    const result = await format(
      '# top\n"""\nA user\n"""\ntype User { id: ID! # the key\n "Display name" name: String }\ntype Query { me: User } # end',
    );
    expect(result.output).toBe(
      [
        '# top',
        '"""',
        'A user',
        '"""',
        'type User {',
        '  id: ID! # the key',
        '  "Display name"',
        '  name: String',
        '}',
        'type Query {',
        '  me: User',
        '} # end',
        '',
      ].join('\n'),
    );
    expect(result.summary).toBe(`${s.valid(s.schemaDefinitions(2))} ${s.schemaClean}`);
  });

  it('indents with four spaces or tabs', async () => {
    expect((await format('{ a { b } }', '4')).output).toBe('{\n    a {\n        b\n    }\n}\n');
    expect((await format('{ a { b } }', 'tab')).output).toBe('{\n\ta {\n\t\tb\n\t}\n}\n');
  });

  it('prints a compact form and says that comments are dropped', async () => {
    const result = await format('query Q { a(x: 1) { b c } } # note\n"desc" scalar D', 'compact');
    expect(result.output).toBe('query Q{a(x:1){b c}}"desc" scalar D');
    expect(result.warnings).toContain(s.commentsDropped);
  });

  it('keeps Unicode in strings and descriptions', async () => {
    const result = await format('{ search(text: "café 😀 日本") { id } }');
    expect(result.output).toBe('{\n  search(text: "café 😀 日本") {\n    id\n  }\n}\n');
  });

  it('formats a mixed document of operations and schema', async () => {
    const result = await format('type Query { a: Int } query { a }');
    expect(result.output).toBe('type Query {\n  a: Int\n}\nquery {\n  a\n}\n');
    expect(result.summary).toBe(
      `${s.valid(`${s.operations(1)}, ${s.schemaDefinitions(1)}`)} ${s.schemaClean}`,
    );
  });

  it('formats newer syntax: descriptions on operations and empty selection sets', async () => {
    expect((await format('"""Op""" query Q { a }')).output).toBe(
      '"""\nOp\n"""\nquery Q {\n  a\n}\n',
    );
    expect((await format('{ viewer { } }')).output).toContain('viewer');
  });

  it('gives empty output for empty input', async () => {
    expect(await format('')).toEqual({ output: '', summary: '', warnings: [] });
    expect(await format(' \n\t')).toEqual({ output: '', summary: '', warnings: [] });
  });

  it('handles a large schema', async () => {
    const types = Array.from({ length: 3000 }, (_, i) => `type T${i} { a: Int b: [String!]! }`);
    const result = await format(`${types.join('\n')}\ntype Query { t: T0 }`);
    expect(result.output.split('\n').length).toBe(3000 * 4 + 3 + 1);
    expect(result.warnings).toEqual([]);
  });
});

describe('schema checks', () => {
  it('reports unknown types, directives and duplicates with their positions', async () => {
    const result = await format(
      'type Query { me: User @key(fields: "id") }\ntype Query { b: Int }',
    );
    expect(result.output).toContain('type Query {');
    expect(result.warnings).toEqual([
      s.schemaIssues(3),
      s.schemaIssueAt(1, 18, 'Unknown type "User".'),
      s.schemaIssueAt(1, 23, 'Unknown directive "@key".'),
      s.schemaIssueAt(1, 6, 'There can be only one type named "Query".'),
    ]);
  });

  it('applies the schema rules once the names are known', async () => {
    const result = await format(
      'interface Node { id: ID! } type A implements Node { name: String } type Query { a: A }',
    );
    expect(result.warnings).toEqual([
      s.schemaIssues(1),
      s.schemaIssueAt(1, 18, 'Interface field Node.id expected but A does not provide it.'),
    ]);
  });

  it('takes a document without a Query type as part of a schema', async () => {
    const result = await format('type User { id: ID! }');
    expect(result.warnings).toEqual([]);
    expect(result.summary).toBe(`${s.valid(s.schemaDefinitions(1))} ${s.schemaClean}`);
  });

  it('does not check operations against anything', async () => {
    const result = await format('query { thisFieldDoesNotExist(on: $nothing) }');
    expect(result.warnings).toEqual([]);
    expect(result.summary).toBe(s.valid(s.operations(1)));
  });

  it('shows at most eight problems', async () => {
    const fields = Array.from({ length: 10 }, (_, i) => `f${i}: Missing${i}`).join(' ');
    const result = await format(`type Query { ${fields} }`);
    expect(result.warnings[0]).toBe(s.schemaIssues(10));
    expect(result.warnings).toHaveLength(10);
    expect(result.warnings[9]).toBe(s.andMore(2));
  });

  it('is not confused by a type called __proto__ or constructor', async () => {
    const result = await format('type constructor { a: Int } type Query { c: constructor }');
    expect(result.warnings).toEqual([]);
  });
});

describe('errors', () => {
  it('reports a syntax error with its line and column', async () => {
    const error = await failure('query {\n  a(b: )\n}');
    expect(error.message).toBe(s.invalid);
    expect(error.detail).toBe(s.atLineColumn(2, 8, 'Unexpected ")".'));
  });

  it('reports an unclosed selection set at the end', async () => {
    const error = await failure('{ a { b }');
    expect(error.detail).toBe(s.atLineColumn(1, 10, 'Expected Name, found <EOF>.'));
  });

  it('refuses a document with only comments', async () => {
    expect((await failure('# nothing here')).message).toBe(s.invalid);
    expect((await failure(',,,')).message).toBe(s.invalid);
  });

  it('refuses a document nested too deeply, without crashing', async () => {
    const deep = `{${'a{'.repeat(100_000)}b${'}'.repeat(100_001)}`;
    const error = await failure(deep);
    expect([s.tooDeep, s.tooManyTokens(MAX_TOKENS)]).toContain(error.message);
  });

  it('refuses more tokens than the limit', async () => {
    const wide = `{${' a'.repeat(MAX_TOKENS + 10)} }`;
    expect((await failure(wide)).message).toBe(s.tooManyTokens(MAX_TOKENS));
  });
});

describe('when the parser runs out of stack in Firefox', () => {
  afterEach(() => {
    vi.doUnmock('graphql');
    vi.resetModules();
  });

  it('says the document is nested too deeply', async () => {
    vi.resetModules();
    vi.doMock('graphql', async (importOriginal) => ({
      ...(await importOriginal<typeof Graphql>()),
      parse: () => {
        // What SpiderMonkey throws where V8 and JavaScriptCore throw a RangeError.
        const recursion = new Error('too much recursion');
        recursion.name = 'InternalError';
        throw recursion;
      },
    }));
    const { formatGraphql: isolated } = await import('./logic');
    const error: unknown = await isolated('{ a }', { indent: '2' }).catch((caught) => caught);
    expect(isToolError(error) && error.message).toBe(s.tooDeep);
  });
});

describe('when the comment-preserving printer fails', () => {
  afterEach(() => {
    vi.doUnmock('prettier/standalone');
    vi.resetModules();
  });

  it('prints with the library and says what was lost', async () => {
    vi.resetModules();
    vi.doMock('prettier/standalone', () => ({
      format: () => Promise.reject(new Error('printer failed')),
    }));
    const { formatGraphql: isolated } = await import('./logic');
    const result = await isolated('# c\n{ a }', { indent: '4' });
    expect(result.output).toBe('{\n  a\n}\n');
    expect(result.warnings).toEqual([s.printerFallback]);
  });
});
