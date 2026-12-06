import { describe, expect, it } from 'vitest';
import { convertConfig, detectFormat, parseEnv, parseIni, typeValue } from './logic';
import type { Options } from './options';
import meta from './meta';
import { s } from './strings';

const base: Options = { from: 'auto', to: 'json', types: false };
const run = (input: string, options: Partial<Options> = {}) =>
  convertConfig(input, { ...base, ...options });
const plain = (value: unknown) => JSON.parse(JSON.stringify(value)) as unknown;

describe('parseEnv', () => {
  it('reads the sample by the dotenv rules', () => {
    const { data, count, warnings, comments } = parseEnv(s.sample);
    expect(plain(data)).toEqual({
      APP_NAME: 'Reading Room',
      APP_PORT: '3000',
      DEBUG: 'true',
      DATABASE_URL: 'postgres://app:secret@localhost:5432/reading',
      GREETING: 'Hello, $USER',
      MOTD: 'Welcome back.\nQuiet hours start at 22:00.',
    });
    expect(count).toBe(6);
    expect(warnings).toEqual([s.duplicates(s.duplicateAt('APP_PORT', [3, 8]))]);
    expect(comments).toBe(true);
  });

  it('handles multi-line quotes, backticks, inline comments and empty values', () => {
    const env =
      'A="line 1\nline 2"\nB=`it\'s "quoted"`\nC=value # note\nD=\nE=a#b\nF=\'#not a comment\'\n';
    expect(plain(parseEnv(env).data)).toEqual({
      A: 'line 1\nline 2',
      B: 'it\'s "quoted"',
      C: 'value',
      D: '',
      E: 'a',
      F: '#not a comment',
    });
  });

  it('keeps Unicode and a key named __proto__', () => {
    const { data } = parseEnv('__proto__=x\nNAME=Zoë 李 👍🏽\n');
    expect(Object.keys(data)).toEqual(['__proto__', 'NAME']);
    expect(data.NAME).toBe('Zoë 李 👍🏽');
  });

  it('reports bad lines and unclosed quotes by line number', () => {
    expect(() => parseEnv('A=1\nnot a setting\n')).toThrow(s.envBadLine(2));
    expect(() => parseEnv('A=1\nB="open\nC=2')).toThrow(s.envUnclosed(2));
  });

  it('scans a quote left open over a huge file once, not once per line', () => {
    expect(() => parseEnv(`A="\n${'x\n'.repeat(500_000)}`)).toThrow(s.envUnclosed(1));
  }, 3000);

  it('stays fast when one key is repeated on every line of a large file', () => {
    const env = parseEnv('A=1\n'.repeat(200_000));
    expect(env.count).toBe(1);
    const ini = parseIni('[s]\na=1\n'.repeat(100_000), false);
    expect(ini.count).toBe(1);
  }, 3000);

  it('keeps an escape that ends one line of a multi-line value', () => {
    expect(parseEnv('A="a\\\nb" # done\nB=2').data.A).toBe('a\\\nb');
  });
});

describe('parseIni', () => {
  it('reads sections, comments, quotes, lists and bare keys', () => {
    const ini = `; global
name = demo
[server]
host = example.org ; inline
port: 8080
path = "C:\\\\data \\"x\\""
url = http://a/b#frag
tags[] = a
tags[] = b
skip-networking
[server]
host = example.com
`;
    const { data, warnings, comments } = parseIni(ini, false);
    expect(plain(data)).toEqual({
      name: 'demo',
      server: {
        host: 'example.com',
        port: '8080',
        path: 'C:\\data "x"',
        url: 'http://a/b#frag',
        tags: ['a', 'b'],
        'skip-networking': '',
      },
    });
    expect(warnings).toEqual([
      s.duplicates(s.duplicateAt('[server] host', [4, 12])),
      s.mergedSections('[server]'),
    ]);
    expect(comments).toBe(true);
  });

  it('types values when asked', () => {
    expect(
      plain(parseIni('a=1\nb=TRUE\nc=007\nd=1.50\ne=9007199254740993\nflag', true).data),
    ).toEqual({
      a: 1,
      b: true,
      c: '007',
      d: 1.5,
      e: '9007199254740993',
      flag: true,
    });
  });

  it('reports bad lines', () => {
    expect(() => parseIni('[open', false)).toThrow(s.iniBadSection(1));
    expect(() => parseIni('ok=1\nhello world', false)).toThrow(s.iniBadLine(2));
  });
});

describe('typeValue and detectFormat', () => {
  it('types only what plainly is a number or boolean', () => {
    expect(typeValue('-12')).toBe(-12);
    expect(typeValue('1e5')).toBe('1e5');
    expect(typeValue('')).toBe('');
    expect(typeValue('False')).toBe(false);
  });
  it.each([
    ['{"a":1}', 'json'],
    ['[db]\nhost=x', 'ini'],
    ['; c\nhost=x', 'ini'],
    ['export A=1', 'env'],
    ['A=1', 'env'],
    ['a: 1\nb: [1, 2]', 'yaml'],
    ['[1, 2', 'yaml'],
  ])('%j is %s', (text, format) => {
    expect(detectFormat(text)).toBe(format);
  });
});

describe('convertConfig', () => {
  it('writes INI from a .env with 150,000 keys, at the top level and in a section', async () => {
    const keys = Array.from({ length: 150_000 }, (_, i) => `K${i}=1`).join('\n');
    const top = await run(keys, { from: 'env', to: 'ini' });
    expect(top.output.split('\n')).toHaveLength(150_001);
    const nested = await run(`[s]\n${keys}`, { from: 'ini', to: 'ini' });
    expect(nested.output.split('\n')).toHaveLength(150_002);
  });

  it('converts .env to JSON, reporting duplicates and comments', async () => {
    const result = await run(s.sample);
    expect(JSON.parse(result.output)).toMatchObject({ APP_PORT: '3000', DEBUG: 'true' });
    expect(result.summary).toBe('6 settings read from .env and written as JSON.');
    expect(result.warnings).toEqual([
      s.duplicates(s.duplicateAt('APP_PORT', [3, 8])),
      s.commentsDropped,
    ]);
    const typed = await run(s.sample, { types: true });
    expect(JSON.parse(typed.output)).toMatchObject({ APP_PORT: 3000, DEBUG: true });
  });

  it('converts INI to YAML', async () => {
    const result = await run('[db]\nhost = localhost\nport = 5432\n', { to: 'yaml', types: true });
    expect(result.output).toBe('db:\n  host: localhost\n  port: 5432\n');
  });

  it('converts JSON to .env, flattening and quoting, and reads it back unchanged', async () => {
    const json = JSON.stringify({
      APP: 'Zoë',
      database: { host: 'db', port: 5432 },
      list: ['a', 'b'],
      spaced: ' padded ',
      quote: "it's",
      multi: 'a\nb',
      hash: 'x#y',
      'bad key': true,
      nothing: null,
    });
    const result = await run(json, { to: 'env' });
    expect(result.output).toBe(
      [
        "APP='Zoë'",
        'database_host=db',
        'database_port=5432',
        'list_0=a',
        'list_1=b',
        "spaced=' padded '",
        'quote="it\'s"',
        'multi="a\\nb"',
        "hash='x#y'",
        'bad_key=true',
        'nothing=',
        '',
      ].join('\n'),
    );
    expect(result.warnings).toEqual([s.flattened, s.renamed('bad key → bad_key')]);
    const back = parseEnv(result.output).data;
    expect(back.multi).toBe('a\nb');
    expect(back.quote).toBe("it's");
    expect(back.spaced).toBe(' padded ');
    expect(back.hash).toBe('x#y');
  });

  it('converts YAML to INI with nested sections, and INI reads it back', async () => {
    const yaml =
      'title: "My app; v2"\nserver:\n  host: example.org\n  tls:\n    enabled: true\n  ports: [80, 443]\n';
    const result = await run(yaml, { to: 'ini' });
    expect(result.output).toBe(
      'title = "My app; v2"\n\n[server]\nhost = example.org\nports[] = 80\nports[] = 443\n\n[server.tls]\nenabled = true\n',
    );
    expect(result.warnings).toEqual([s.deepSections]);
    expect(plain(parseIni(result.output, true).data)).toEqual({
      title: 'My app; v2',
      server: { host: 'example.org', ports: [80, 443] },
      'server.tls': { enabled: true },
    });
  });

  it('reports duplicate keys in JSON', async () => {
    const result = await run('{"a":1,"b":{"c":1,"c":2},"a":3}', { to: 'yaml' });
    expect(result.output).toBe('a: 3\nb:\n  c: 2\n');
    expect(result.warnings).toEqual([
      s.duplicates([s.duplicateAt('b.c', [1]), s.duplicateAt('a', [1])].join('; ')),
    ]);
  });

  it('handles a large file', async () => {
    const env = Array.from({ length: 50000 }, (_, i) => `KEY_${i}=value ${i}`).join('\n');
    const result = await run(env, { to: 'ini' });
    expect(result.summary).toBe('50,000 settings read from .env and written as INI.');
  });

  it('refuses what is not a set of settings', async () => {
    await expect(run('# only a comment\n\n')).rejects.toThrow(s.nothing);
    await expect(run('[1, 2]')).rejects.toThrow(s.notAnObject);
    await expect(run('{"a":', { from: 'json' })).rejects.toThrow('line 1, column 6');
    await expect(run('a: [1', { from: 'yaml' })).rejects.toThrow('This is not valid YAML');
    await expect(run('a: &x [*x]', { from: 'yaml' })).rejects.toThrow();
    const deep = `${'{"a":'.repeat(70)}1${'}'.repeat(70)}`;
    await expect(run(deep)).rejects.toThrow(s.tooDeep(64));
    const bomb = [
      'a: &a [x, x, x, x, x, x, x, x, x, x]',
      ...'bcdefgh'
        .split('')
        .map((k, i) => `${k}: &${k} [${Array(10).fill(`*${'abcdefgh'[i]}`).join(', ')}]`),
    ].join('\n');
    await expect(run(bomb, { from: 'yaml' })).rejects.toThrow('more than 200,000 values');
  });
});

describe('search-result copy', () => {
  it('has a page title of 30 to 65 characters and a description of 100 to 160', () => {
    // The page title is the tool's title plus " · " and the site's name, eleven characters.
    expect(meta.title.length + 11).toBeGreaterThanOrEqual(30);
    expect(meta.title.length + 11).toBeLessThanOrEqual(65);
    expect(meta.description.length).toBeGreaterThanOrEqual(100);
    expect(meta.description.length).toBeLessThanOrEqual(160);
  });
});
