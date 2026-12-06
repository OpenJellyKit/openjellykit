import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { MAX_HEIGHT, MAX_VALUES, convert, measure } from './logic';
import type { Options } from './options';
import { s } from './strings';

const toJson: Options = { to: 'json', indent: '2', yamlStyle: 'clean', sortKeys: false };
const toYaml: Options = { ...toJson, to: 'yaml' };
const keep: Options = { ...toYaml, yamlStyle: 'keep' };

async function json(input: string, options: Partial<Options> = {}): Promise<unknown> {
  return JSON.parse((await convert(input, { ...toJson, ...options })).output);
}

async function failure(input: string, options: Options = toJson): Promise<ToolError> {
  try {
    await convert(input, options);
  } catch (error) {
    if (error instanceof ToolError) return error;
    throw error;
  }
  throw new Error('expected a ToolError');
}

describe('YAML to JSON', () => {
  it('converts mappings, sequences and YAML 1.2 core scalars', async () => {
    expect(
      await json(
        'name: Ada\nage: 36\nratio: 0.5\nok: true\nnone: ~\nhex: 0x1F\noct: 0o17\nlist: [1, two]\nnested:\n  - a: 1\n',
      ),
    ).toEqual({
      name: 'Ada',
      age: 36,
      ratio: 0.5,
      ok: true,
      none: null,
      hex: 31,
      oct: 15,
      list: [1, 'two'],
      nested: [{ a: 1 }],
    });
  });

  it('keeps YAML 1.1 words and dates as strings, as YAML 1.2 does', async () => {
    expect(await json('a: yes\nb: off\nd: 2024-01-02\nv: 1.10')).toEqual({
      a: 'yes',
      b: 'off',
      d: '2024-01-02',
      v: 1.1,
    });
  });

  it('reads block text exactly', async () => {
    expect(await json('lit: |\n  one\n  two\nfold: >-\n  three\n  four\n')).toEqual({
      lit: 'one\ntwo\n',
      fold: 'three four',
    });
  });

  it('formats with the chosen indent and a final newline', async () => {
    expect((await convert('a: [1]', toJson)).output).toBe('{\n  "a": [\n    1\n  ]\n}\n');
    expect((await convert('a: 1', { ...toJson, indent: '4' })).output).toBe('{\n    "a": 1\n}\n');
  });

  it('sorts keys at every level when asked, including __proto__', async () => {
    const output = (
      await convert('b: 1\n__proto__: {z: 1, a: 2}\na: 3', { ...toJson, sortKeys: true })
    ).output;
    expect(output).toBe(
      '{\n  "__proto__": {\n    "a": 2,\n    "z": 1\n  },\n  "a": 3,\n  "b": 1\n}\n',
    );
  });

  it('expands aliases', async () => {
    expect(await json('base: &b {x: 1}\ncopy: *b')).toEqual({ base: { x: 1 }, copy: { x: 1 } });
  });

  it('applies << merge keys, with keys written alongside taking precedence', async () => {
    const input = 'defaults: &d {image: node, retries: 2}\njob:\n  <<: *d\n  retries: 5\n';
    const expected = {
      defaults: { image: 'node', retries: 2 },
      job: { image: 'node', retries: 5 },
    };
    expect(await json(input)).toEqual(expected);
    expect(await json('a: &a {x: 1}\nb: &b {y: 2}\nc:\n  <<: [*a, *b]\n')).toEqual({
      a: { x: 1 },
      b: { y: 2 },
      c: { x: 1, y: 2 },
    });
    expect((await convert(input, toYaml)).output).toBe(
      'defaults:\n  image: node\n  retries: 2\njob:\n  image: node\n  retries: 5\n',
    );
  });

  it('turns several documents into an array, and says so', async () => {
    const result = await convert('a: 1\n---\nb: 2\n', toJson);
    expect(JSON.parse(result.output)).toEqual([{ a: 1 }, { b: 2 }]);
    expect(result.warnings).toContain(s.multipleToArray(2));
    expect(result.summary).toBe('2 documents converted to JSON.');
  });

  it('warns about numbers JSON cannot hold', async () => {
    const result = await convert(
      'n: .nan\ni: -.inf\nbig: 12345678901234567890\nfine: 9007199254740991',
      toJson,
    );
    expect(JSON.parse(result.output)).toMatchObject({ n: null, i: null, fine: 9007199254740991 });
    expect(result.warnings).toContain(s.lossyNumbers(3));
  });

  it('handles Unicode keys and values', async () => {
    expect(await json('日本: "🎉 ü"\n"Ελλάδα": [ñ]')).toEqual({ 日本: '🎉 ü', Ελλάδα: ['ñ'] });
  });
});

describe('JSON to YAML', () => {
  it('writes clean block YAML and quotes strings that would change meaning', async () => {
    const output = (
      await convert('{"a": "yes", "b": "1.0", "c": "", "d": [1, {"e": null}], "f": "x: y"}', toYaml)
    ).output;
    expect(output).toBe("a: 'yes'\nb: '1.0'\nc: ''\nd:\n  - 1\n  - e: null\nf: 'x: y'\n");
  });

  it('round-trips JSON through YAML', async () => {
    const original = {
      id: 7,
      tags: ['a', 'b'],
      deep: { list: [{ x: 'multi\nline' }], empty: {} },
      n: -0.25,
    };
    const yaml = (await convert(JSON.stringify(original), toYaml)).output;
    expect(await json(yaml)).toEqual(original);
  });

  it('uses 4-space indentation and sorted keys when asked', async () => {
    expect(
      (await convert('{"b": {"y": 1, "x": 2}, "a": 0}', { ...toYaml, indent: '4', sortKeys: true }))
        .output,
    ).toBe("a: 0\nb:\n    x: 2\n    'y': 1\n");
  });

  it('separates several documents with ---', async () => {
    expect((await convert('a: 1\n---\nb: 2', toYaml)).output).toBe('a: 1\n---\nb: 2\n');
  });

  it('does not fold long strings', async () => {
    const long = 'word '.repeat(40).trim();
    expect((await convert(JSON.stringify({ long }), toYaml)).output).toBe(`long: ${long}\n`);
  });

  it('warns when integers beyond 2^53 were rounded', async () => {
    expect((await convert('{"id": 12345678901234567890}', toYaml)).warnings).toEqual([
      s.roundedIntegers(1),
    ]);
  });
});

describe('YAML to YAML, keeping the original style', () => {
  it('re-indents while keeping quotes, flow collections, block text and anchors', async () => {
    const input = 'a:\n      - "x"\n      - [1,2]\nb: &k {c: d}\nr: *k\nt: |\n   keep\n';
    expect((await convert(input, keep)).output).toBe(
      'a:\n  - "x"\n  - [1, 2]\nb: &k {c: d}\nr: *k\nt: |\n  keep\n',
    );
  });

  it('keeps big integers exactly', async () => {
    expect((await convert('id: 12345678901234567890', keep)).output).toBe(
      'id: 12345678901234567890\n',
    );
  });

  it('sorts mapping keys', async () => {
    expect((await convert('z: 1\na:\n  y: 2\n  b: 3\n', { ...keep, sortKeys: true })).output).toBe(
      'a:\n  b: 3\n  y: 2\nz: 1\n',
    );
  });

  it('says comments are not carried over', async () => {
    const result = await convert('# heading\na: 1 # note\n', keep);
    expect(result.output).toBe('a: 1\n');
    expect(result.warnings).toEqual([s.commentsDropped]);
  });

  it('formats the sample', async () => {
    const result = await convert(s.sample, keep);
    expect(result.output).toContain('  ports: [8080, 8443]\n');
    expect(result.output).toContain('  - "offline: yes"\n');
    expect(await json(result.output)).toEqual(await json(s.sample));
  });
});

describe('errors and hostile input', () => {
  it('points to the line and column of a syntax error', async () => {
    const error = await failure('a: 1\nb: [2, 3\nc: 4');
    expect(error.message).toMatch(
      /^This is not valid YAML or JSON: the problem is on line \d+, column \d+\.$/,
    );
    expect((await failure('a: 1\na: 2')).message).toBe(s.invalidAt(2, 1));
    expect((await failure('a: 1\n\tb: 2')).message).toBe(s.invalidAt(2, 1));
  });

  it('reports the same error in keep mode', async () => {
    expect((await failure('a: [1', keep)).message).toMatch(/^This is not valid YAML or JSON/);
  });

  it('refuses text with no data in it', async () => {
    expect((await failure('# only a comment')).message).toBe(s.noDocuments);
    expect((await failure('---\n---\n')).message).toBe(s.noDocuments);
  });

  it('refuses an anchor that contains itself', async () => {
    expect((await failure('a: &a [*a]')).message).toMatch(
      /^This is not valid YAML or JSON|anchor refers to itself/,
    );
  });

  it('refuses a billion-laughs alias bomb without expanding it', async () => {
    const levels = ['a: &a ["lol","lol","lol","lol","lol","lol","lol","lol","lol"]'];
    for (let level = 1; level < 9; level++) {
      const previous = String.fromCharCode(96 + level);
      const name = String.fromCharCode(97 + level);
      levels.push(`${name}: &${name} [${Array(9).fill(`*${previous}`).join(',')}]`);
    }
    expect((await failure(levels.join('\n'))).message).toBe(s.tooLarge('1,000,000'));
  });

  it('refuses nesting deeper than the parser allows', async () => {
    const deep = `${'['.repeat(1000)}${']'.repeat(1000)}`;
    expect((await failure(deep)).message).toMatch(/^This is not valid YAML or JSON/);
  });

  it('handles a large document', async () => {
    const rows = Array.from(
      { length: 20_000 },
      (_, index) => `- id: ${index}\n  name: item ${index}`,
    ).join('\n');
    const parsed = (await json(rows)) as unknown[];
    expect(parsed).toHaveLength(20_000);
    expect(parsed[19_999]).toEqual({ id: 19_999, name: 'item 19999' });
  });
});

describe('measure', () => {
  it('counts shared values once per use and detects cycles', () => {
    const shared = [1, 2, 3];
    expect(measure([{ a: shared, b: shared }])).toMatchObject({ size: 9 });
    const cyclic: unknown[] = [];
    cyclic.push(cyclic);
    expect(() => measure([cyclic])).toThrow(s.cycle);
  });

  it('refuses data nested too deeply once expanded', () => {
    let value: unknown = 1;
    for (let depth = 0; depth < MAX_HEIGHT + 5; depth++) value = [value];
    expect(() => measure([value])).toThrow(s.tooDeep(MAX_HEIGHT));
  });

  it('stops counting at the limit', () => {
    const wide = Array.from({ length: MAX_VALUES + 1 }, () => 0);
    expect(() => measure([wide])).toThrow(ToolError);
  });
});
