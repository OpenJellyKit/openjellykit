import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { calculate, generateAxios } from './logic';
import { fields, type Inputs } from './options';

const base: Inputs = defaultValues(fields);

function inputs(overrides: Partial<Inputs>): Inputs {
  return { ...base, loading: 'global', ...overrides };
}

type Config = {
  method?: string;
  url?: string;
  headers?: Record<string, string>;
  data?: unknown;
};

/**
 * Runs the generated code against a stand-in Axios that, like the real one,
 * turns every shorthand into one config object. That object is what is checked.
 */
async function run(source: string): Promise<{ config: Config; logged: unknown[] }> {
  let config: Config = {};
  const logged: unknown[] = [];
  const axios = Object.assign(
    async (given: Config) => {
      config = given;
      return { data: { saved: true } };
    },
    Object.fromEntries(
      ['get', 'delete', 'head', 'options'].map((method) => [
        method,
        (url: string, extra: Config = {}) => axios({ ...extra, method, url }),
      ]),
    ),
    Object.fromEntries(
      ['post', 'put', 'patch'].map((method) => [
        method,
        (url: string, data: unknown, extra: Config = {}) =>
          axios({ ...extra, method, url, data: data ?? undefined }),
      ]),
    ),
  );
  const context = vm.createContext({
    axios,
    URLSearchParams,
    console: { log: (value: unknown) => logged.push(value), error: () => undefined },
  });
  await vm.runInContext(`(async () => {\n${source}\n})()`, context);
  return { config, logged };
}

describe('generateAxios', () => {
  it('writes the default request exactly', () => {
    expect(generateAxios(base).code).toBe(
      [
        "import axios from 'axios';",
        '',
        'const data = {',
        "  name: 'Ada Lovelace',",
        "  email: 'ada@example.com',",
        "  plan: 'team',",
        '  seats: 5,',
        '};',
        '',
        "const response = await axios.post('https://api.example.com/v1/customers', data, {",
        '  headers: {',
        "    'Authorization': 'Bearer YOUR_TOKEN',",
        '  },',
        '});',
        'console.log(response.data);',
      ].join('\n'),
    );
  });

  it('produces code that sends what the form says, in both call forms', async () => {
    for (const call of ['shorthand', 'config'] as const) {
      const { config, logged } = await run(generateAxios(inputs({ call })).code);
      expect(config).toEqual({
        method: 'post',
        url: 'https://api.example.com/v1/customers',
        headers: { Authorization: 'Bearer YOUR_TOKEN' },
        data: { name: 'Ada Lovelace', email: 'ada@example.com', plan: 'team', seats: 5 },
      });
      expect(logged).toEqual([{ saved: true }]);
    }
  });

  it('writes the config form with the method in lower case', () => {
    const { code } = generateAxios(inputs({ call: 'config', method: 'PUT' }));
    expect(code).toContain(
      "axios({\n  method: 'put',\n  url: 'https://api.example.com/v1/customers',",
    );
    expect(code).toContain('\n  data,\n})');
  });

  it('writes a plain GET without a config object', async () => {
    const { code } = generateAxios(inputs({ method: 'GET', headers: '', bodyKind: 'none' }));
    expect(code).toBe(
      "const response = await axios.get('https://api.example.com/v1/customers');\nconsole.log(response.data);",
    );
    expect((await run(code)).config).toEqual({
      method: 'get',
      url: 'https://api.example.com/v1/customers',
    });
  });

  it('passes null for a POST with headers but no body', async () => {
    const { code } = generateAxios(inputs({ bodyKind: 'none' }));
    expect(code).toContain("axios.post('https://api.example.com/v1/customers', null, {");
    expect((await run(code)).config.data).toBeUndefined();
  });

  it('puts the body of a DELETE in the config, and warns about one on GET', async () => {
    const remove = generateAxios(inputs({ method: 'DELETE' }));
    expect(remove.notes).toEqual([]);
    expect((await run(remove.code)).config.data).toMatchObject({ seats: 5 });
    const get = generateAxios(inputs({ method: 'GET' }));
    expect(get.notes[0]).toBe(
      'Browsers send no body with GET, so Axios drops it there; Node.js sends it. Many servers ignore a GET body either way.',
    );
  });

  it('writes a promise chain that runs', async () => {
    const { code } = generateAxios(inputs({ style: 'then' }));
    expect(code).toContain('  .then((response) => {\n    console.log(response.data);\n  })');
    expect((await run(code)).logged).toEqual([{ saved: true }]);
  });

  it('sends form fields as URLSearchParams, repeated names included', async () => {
    const unique = await run(
      generateAxios(inputs({ bodyKind: 'form', body: 'city=Zürich & co\nnote=a=b' })).code,
    );
    expect(String(unique.config.data)).toBe('city=Z%C3%BCrich+%26+co&note=a%3Db');
    const repeated = await run(
      generateAxios(inputs({ bodyKind: 'form', body: 'id=1\nid=2' })).code,
    );
    expect(String(repeated.config.data)).toBe('id=1&id=2');
  });

  it('labels a text body unless the person did', async () => {
    const text = "it's ✓\nline two";
    const plain = generateAxios(inputs({ bodyKind: 'text', body: text, headers: '' }));
    expect(plain.notes).toEqual([
      'A Content-Type: text/plain header is added so the server is told what the text is.',
    ]);
    const sent = await run(plain.code);
    expect(sent.config.data).toBe(text);
    expect(sent.config.headers).toEqual({ 'Content-Type': 'text/plain' });
    const labelled = generateAxios(
      inputs({ bodyKind: 'text', body: 'a,b', headers: 'content-type: text/csv' }),
    );
    expect(labelled.notes).toEqual([]);
  });

  it('sends JSON it cannot rebuild exactly as text', async () => {
    for (const body of ['{"id": 12345678901234567891}', '"just a string"', '42']) {
      const generated = generateAxios(inputs({ body, headers: '' }));
      const { config } = await run(generated.code);
      expect(config.data).toBe(body.replace(': ', ':'));
      expect(config.headers).toEqual({ 'Content-Type': 'application/json' });
      expect(generated.notes).toHaveLength(1);
    }
  });

  it('keeps Unicode and a __proto__ key through the code', async () => {
    const body = '{"__proto__":{"admin":true},"名前":"Zoë 👋","q":"it\'s"}';
    const { config } = await run(generateAxios(inputs({ body })).code);
    expect(JSON.stringify(config.data)).toBe(JSON.stringify(JSON.parse(body)));
  });

  it('joins repeated headers and flags the ones a browser drops', () => {
    const { notes } = generateAxios(inputs({ headers: 'X-A: 1\nx-a: 2\nHost: example.com' }));
    expect(notes).toEqual([
      'Repeated headers were joined into one, since a headers object holds each name once: X-A.',
      'Browsers do not let a script set Host, and quietly send the request without it. Node.js sends it as written.',
    ]);
  });

  it('reports a bad form in words', () => {
    expect(() => generateAxios(inputs({ url: '' }))).toThrow(
      'Enter the address the request goes to.',
    );
    expect(() => generateAxios(inputs({ headers: 'nope' }))).toThrow(
      'Header line 1 has no colon between name and value.',
    );
  });

  it('puts the code first in the readout', () => {
    expect(calculate(base).sections).toHaveLength(1);
    expect(calculate(base).sections[0]?.kind).toBe('code');
  });
});
