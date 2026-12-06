import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  MAX_ROWS,
  TEMPLATES,
  TYPE_NAMES,
  generateMock,
  generateRows,
  parseSchema,
  seeded,
} from './logic';
import type { Options } from './options';
import { s } from './strings';
import words from './words.json';

const base: Options = { template: 'users', rows: 10, format: 'json', name: 'records', seed: 1 };

async function records(
  schema: string,
  options: Partial<Options> = {},
): Promise<Record<string, unknown>[]> {
  return JSON.parse((await generateMock(schema, { ...base, ...options })).output) as Record<
    string,
    unknown
  >[];
}

async function failure(schema: string, options: Partial<Options> = {}): Promise<string> {
  try {
    await generateMock(schema, { ...base, ...options });
  } catch (error) {
    if (error instanceof ToolError) return error.message;
    throw error;
  }
  throw new Error('expected a ToolError');
}

describe('seeded', () => {
  it('is deterministic, in range and different per seed', () => {
    const a = seeded(7);
    const b = seeded(7);
    const first = Array.from({ length: 1000 }, () => a());
    expect(Array.from({ length: 1000 }, () => b())).toEqual(first);
    expect(first.every((value) => value >= 0 && value < 1)).toBe(true);
    expect(seeded(8)()).not.toBe(seeded(7)());
    const mean = first.reduce((sum, value) => sum + value, 0) / first.length;
    expect(mean).toBeGreaterThan(0.45);
    expect(mean).toBeLessThan(0.55);
  });
});

describe('parseSchema', () => {
  it('reads names, types, arguments and optional marks, skipping comments', () => {
    const columns = parseSchema(
      '# heading\n\nfirst name : firstName\nscore: integer(1, 5)\nnote: sentence?\n',
    );
    expect(columns.map(({ name, type, kind, optional }) => [name, type, kind, optional])).toEqual([
      ['first name', 'firstName', 'text', false],
      ['score', 'integer', 'integer', false],
      ['note', 'sentence', 'text', true],
    ]);
  });

  it('accepts type names in any case and a JSON object', () => {
    expect(parseSchema('a: FULLNAME')[0]?.type).toBe('fullName');
    expect(
      parseSchema('{"名前": "fullName", "n": "integer(1, 2)?"}').map((c) => [c.name, c.optional]),
    ).toEqual([
      ['名前', false],
      ['n', true],
    ]);
  });

  it('explains every mistake with its line', () => {
    const cases: [string, string][] = [
      ['', s.noColumns],
      ['# only', s.noColumns],
      ['just words', s.badLine(1)],
      ['a: nope', s.unknownType('nope', 1)],
      ['a: id\na: id', s.duplicateName('a')],
      ['a: email(1)', s.noArguments(1)],
      ['a: integer(1)', s.needsRange(1)],
      ['a: integer(5, 1)', s.minAboveMax(1)],
      ['a: integer(1.5, 3)', s.wholeNumbers(1)],
      ['a: integer(x, 3)', s.badNumber('x', 1)],
      ['a: decimal(1, 2, 9)', s.badPlaces(1)],
      ['a: date(2024-02-30, 2024-03-01)', s.badDate('2024-02-30', 1)],
      ['a: date(2024-01-01)', s.needsDates(1)],
      ['a: boolean(120)', s.needsPercent(1)],
      ['a: oneOf()', s.needsChoices(1)],
      ['a: words(0)', s.needsCount(1)],
      ['[1, 2]', s.badJsonSchema],
      ['{"a": 1}', s.badJsonSchema],
    ];
    for (const [schema, message] of cases) {
      expect(() => parseSchema(schema), schema).toThrow(message);
    }
    expect(() => parseSchema(Array.from({ length: 61 }, (_, i) => `c${i}: id`).join('\n'))).toThrow(
      s.tooManyColumns(60),
    );
  });

  it('lists the known types when one is unknown', () => {
    try {
      parseSchema('x: banana');
    } catch (error) {
      expect((error as ToolError).detail).toBe(s.knownTypes(TYPE_NAMES.join(', ')));
    }
  });

  it('keeps hostile names as ordinary names', () => {
    expect(parseSchema('__proto__: id\nconstructor: word').map((c) => c.name)).toEqual([
      '__proto__',
      'constructor',
    ]);
  });
});

describe('generated values', () => {
  const every = TYPE_NAMES.filter((type) => type !== 'oneOf')
    .map((type) => `${type}: ${type}`)
    .join('\n');

  it('produces every type with the right shape', async () => {
    const rows = await records(every, { rows: 200, seed: 42 });
    expect(rows).toHaveLength(200);
    rows.forEach((row, index) => {
      expect(row.id).toBe(index + 1);
      expect(row.uuid).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
      expect(row.email).toMatch(/^[a-z]+\.[a-z]+\d{1,2}@example\.(com|org|net)$/);
      expect(row.username).toMatch(/^[a-z]+[a-z]\d{2,3}$/);
      expect(row.phone).toMatch(/^\(\d{3}\) 555-01\d{2}$/);
      expect(row.postcode).toMatch(/^\d{5}$/);
      expect(row.latitude as number).toBeGreaterThanOrEqual(-90);
      expect(row.latitude as number).toBeLessThanOrEqual(90);
      expect(row.longitude as number).toBeGreaterThanOrEqual(-180);
      expect(row.sku).toMatch(/^SKU-[A-Z2-9]{6}$/);
      expect(row.ipv4).toMatch(/^(192\.0\.2|198\.51\.100|203\.0\.113)\.\d{1,3}$/);
      expect(row.color).toMatch(/^#[0-9a-f]{6}$/);
      expect(row.url).toMatch(/^https:\/\/example\.com\/[a-z]+-[a-z]+$/);
      expect(row.sentence).toMatch(/^[A-Z][a-z ]+\.$/);
      expect(row.date).toMatch(/^202[0-5]-\d{2}-\d{2}$/);
      expect(row.datetime).toMatch(/^202[0-5]-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
      expect(typeof row.boolean).toBe('boolean');
      expect(Number.isInteger(row.integer)).toBe(true);
      expect(row.words).toMatch(/^[a-z]+ [a-z]+ [a-z]+$/);
      expect(row.fullName).toBe(`${String(row.firstName)} ${String(row.lastName)}`);
      expect(
        words.places.some(
          ([city, country, cc]) =>
            city === row.city && country === row.country && cc === row.countryCode,
        ),
      ).toBe(true);
    });
  });

  it('keeps one person per row across name, email and username', async () => {
    const rows = await records('first: firstName\nlast: lastName\nemail: email', { rows: 50 });
    for (const row of rows) {
      const ascii = (text: unknown) =>
        String(text).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
      expect(String(row.email).startsWith(`${ascii(row.first)}.${ascii(row.last)}`)).toBe(true);
    }
  });

  it('respects ranges at their boundaries', async () => {
    const rows = await records(
      'i: integer(-3, -3)\nd: decimal(0, 1, 0)\np: price(5, 5)\nday: date(2024-02-29, 2024-02-29)\nt: datetime(2024-12-31, 2024-12-31)\nb: boolean(0)\nc: oneOf(only)',
      { rows: 100 },
    );
    for (const row of rows) {
      expect(row).toMatchObject({ i: -3, p: 5, day: '2024-02-29', b: false, c: 'only' });
      expect([0, 1]).toContain(row.d);
      expect(String(row.t).startsWith('2024-12-31T')).toBe(true);
    }
    const decimals = await records('v: decimal(1, 2, 3)', { rows: 200 });
    for (const row of decimals) expect(Math.round((row.v as number) * 1000) / 1000).toBe(row.v);
  });

  it('leaves optional values empty about one time in five', async () => {
    const rows = await records('n: word?', { rows: 5000 });
    const empty = rows.filter((row) => row.n === null).length;
    expect(empty).toBeGreaterThan(800);
    expect(empty).toBeLessThan(1200);
  });

  it('gives the same data for the same seed and different data for another', async () => {
    const one = await generateMock(TEMPLATES.orders, { ...base, seed: 5 });
    expect((await generateMock(TEMPLATES.orders, { ...base, seed: 5 })).output).toBe(one.output);
    expect((await generateMock(TEMPLATES.orders, { ...base, seed: 6 })).output).not.toBe(
      one.output,
    );
  });

  it('uses the template while the schema is empty, and says so', async () => {
    for (const template of ['users', 'orders', 'products', 'addresses'] as const) {
      const result = await generateMock('  ', { ...base, template });
      const rows = JSON.parse(result.output) as Record<string, unknown>[];
      expect(Object.keys(rows[0] ?? {})).toEqual(
        parseSchema(TEMPLATES[template]).map((c) => c.name),
      );
    }
    expect((await generateMock('', base)).summary).toBe(
      '10 rows of 9 fields generated from the Users template.',
    );
    expect((await generateMock('a: id', { ...base, rows: 1 })).summary).toBe(
      '1 row of 1 field generated.',
    );
  });

  it('generates the largest allowed set quickly and refuses more', async () => {
    const started = Date.now();
    expect(await records('', { rows: MAX_ROWS })).toHaveLength(MAX_ROWS);
    expect(Date.now() - started).toBeLessThan(5000);
    expect(await failure('', { rows: MAX_ROWS + 1 })).toBe(s.badRows(MAX_ROWS));
    expect(await failure('', { rows: 0 })).toBe(s.badRows(MAX_ROWS));
  });

  it('works directly with generateRows', () => {
    const rows = generateRows(parseSchema('a: id\nb: oneOf(x)'), 3, seeded(1), words);
    expect(rows).toEqual([
      [1, 'x'],
      [2, 'x'],
      [3, 'x'],
    ]);
  });
});

describe('output formats', () => {
  const schema =
    'id: id\nlabel: oneOf(it\'s, "quoted", =SUM(A1))\nprice: price(1, 1)\nok: boolean(100)\nnote: word?';

  it('writes CSV with a header, quoting and formula escaping', async () => {
    const output = (await generateMock(schema, { ...base, format: 'csv', rows: 3, seed: 3 }))
      .output;
    const lines = output.trimEnd().split(/\r?\n/);
    expect(lines[0]).toBe('id,label,price,ok,note');
    expect(lines).toHaveLength(4);
    expect(output).not.toMatch(/(^|,)=SUM/m);
  });

  it('writes SQL with a table definition and escaped values', async () => {
    const output = (
      await generateMock(
        "id: id\nname: oneOf(O'Brien)\nwhen: date(2024-01-01, 2024-01-01)\nflag: boolean(100)\nnote: word?",
        {
          ...base,
          format: 'sql',
          rows: 1,
          name: 'my "table"',
          seed: 2,
        },
      )
    ).output;
    expect(output).toBe(
      'CREATE TABLE "my ""table""" (\n  "id" INTEGER NOT NULL,\n  "name" TEXT NOT NULL,\n  "when" DATE NOT NULL,\n  "flag" BOOLEAN NOT NULL,\n  "note" TEXT\n);\n\n' +
        `INSERT INTO "my ""table""" ("id", "name", "when", "flag", "note") VALUES (1, 'O''Brien', '2024-01-01', TRUE, ${output.includes(', NULL);') ? 'NULL' : (output.match(/, '([a-z]+)'\);/)?.[0].slice(2, -2) ?? '')});\n`,
    );
  });

  it('writes TypeScript with a type and quoted keys where needed', async () => {
    const output = (
      await generateMock(
        'id: id\nfull name: oneOf(Ana)\nscore: decimal(1, 1)\nseen: boolean(0)\nnick: oneOf(x)?',
        {
          ...base,
          format: 'typescript',
          rows: 1,
          name: 'team members',
          seed: 9,
        },
      )
    ).output;
    expect(output.split('\n').slice(0, 9).join('\n')).toBe(
      'export type TeamMembers = {\n  id: number;\n  "full name": string;\n  score: number;\n  seen: boolean;\n  nick: string | null;\n};\n\nexport const team_members: TeamMembers[] = [',
    );
    expect(output).toMatch(
      /^ {2}\{ id: 1, "full name": "Ana", score: 1, seen: false, nick: (null|"x") \},$/m,
    );
  });

  it('writes valid identifiers for names that start with a digit or are reserved words', async () => {
    const head = async (name: string) =>
      (await generateMock('id: id', { ...base, format: 'typescript', rows: 1, name })).output
        .split('\n')
        .filter((line) => line.startsWith('export'));
    expect(await head('2024 orders')).toEqual([
      'export type _2024Orders = {',
      'export const _2024_orders: _2024Orders[] = [',
    ]);
    expect(await head('package')).toEqual([
      'export type Package = {',
      'export const package_: Package[] = [',
    ]);
    expect(await head('Default')).toEqual([
      'export type Default = {',
      'export const default_: Default[] = [',
    ]);
  });

  it('needs a name for SQL and TypeScript', async () => {
    expect(await failure('a: id', { format: 'sql', name: '  ' })).toBe(s.needsName);
    expect(await failure('a: id', { format: 'typescript', name: '' })).toBe(s.needsName);
  });

  it('keeps Unicode and hostile column names in JSON', async () => {
    const rows = await records('__proto__: id\nnom: oneOf(Zoë 🎉)', { rows: 1 });
    expect(Object.keys(rows[0] ?? {})).toEqual(['__proto__', 'nom']);
    expect(rows[0]?.nom).toBe('Zoë 🎉');
  });
});
