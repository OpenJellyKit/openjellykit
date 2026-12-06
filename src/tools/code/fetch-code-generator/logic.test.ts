import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { defaultValues } from '@/lib/fields';
import { calculate, generateFetch } from './logic';
import { fields, type Inputs } from './options';

const base: Inputs = defaultValues(fields);

function inputs(overrides: Partial<Inputs>): Inputs {
  return { ...base, ...overrides };
}

type Call = { url: string; init: Record<string, unknown> | undefined; logged: unknown[] };

/**
 * Runs the generated code against a stand-in fetch and reports what it was
 * asked to send: the independent check that the code means what the form says.
 */
async function run(source: string, status = 200): Promise<Call> {
  const call: Call = { url: '', init: undefined, logged: [] };
  const context = vm.createContext({
    URLSearchParams,
    JSON,
    Error,
    console: { log: (value: unknown) => call.logged.push(value), error: () => undefined },
    fetch: async (url: string, init?: Record<string, unknown>) => {
      call.url = url;
      call.init = init;
      return {
        ok: status < 400,
        status,
        statusText: status < 400 ? 'OK' : 'Not Found',
        json: async () => ({ received: true }),
        text: async () => 'plain',
      };
    },
  });
  await vm.runInContext(`(async () => {\n${source}\n})()`, context);
  return call;
}

describe('generateFetch', () => {
  it('writes the default request exactly', () => {
    expect(generateFetch(base).code).toBe(
      [
        "const response = await fetch('https://api.example.com/v1/orders', {",
        "  method: 'POST',",
        '  headers: {',
        "    'Authorization': 'Bearer YOUR_TOKEN',",
        "    'Accept': 'application/json',",
        "    'Content-Type': 'application/json',",
        '  },',
        '  body: JSON.stringify({',
        "    item: 'notebook',",
        '    quantity: 2,',
        '    gift: false,',
        '  }),',
        '});',
        '',
        'if (!response.ok) {',
        '  throw new Error(`Request failed: ${response.status} ${response.statusText}`);',
        '}',
        '',
        'const data = await response.json();',
        'console.log(data);',
      ].join('\n'),
    );
  });

  it('produces code that sends what the form says', async () => {
    const call = await run(generateFetch(base).code);
    expect(call.url).toBe('https://api.example.com/v1/orders');
    expect(call.init?.method).toBe('POST');
    expect(JSON.parse(call.init?.body as string)).toEqual({
      item: 'notebook',
      quantity: 2,
      gift: false,
    });
    expect(call.logged).toEqual([{ received: true }]);
  });

  it('keeps Unicode, quotes and a __proto__ key intact through the code', async () => {
    const body = '{"__proto__":{"x":1},"name":"Zoë 👋 it\'s \\"ok\\"\\n","日本":[]}';
    const call = await run(generateFetch(inputs({ body })).code);
    expect(call.init?.body).toBe(JSON.stringify(JSON.parse(body)));
    expect((call.init?.headers as Record<string, string>)['Authorization']).toBe(
      'Bearer YOUR_TOKEN',
    );
  });

  it('writes a bare call for a plain GET', () => {
    expect(
      generateFetch(
        inputs({
          method: 'GET',
          headers: '',
          bodyKind: 'none',
          checkStatus: false,
          response: 'text',
        }),
      ).code,
    ).toBe(
      "const response = await fetch('https://api.example.com/v1/orders');\n\nconst data = await response.text();\nconsole.log(data);",
    );
  });

  it('drops a body that GET cannot carry, and says so', () => {
    const { code, notes } = generateFetch(inputs({ method: 'GET' }));
    expect(code).not.toContain('body:');
    expect(notes[0]).toBe(
      'Browsers refuse to send a body with GET, so fetch would throw. The body is left out; choose POST, PUT or PATCH to send it.',
    );
  });

  it('does not read a HEAD response', () => {
    const { code, notes } = generateFetch(inputs({ method: 'HEAD', bodyKind: 'none' }));
    expect(code).toContain('console.log(response.status);');
    expect(notes).toContain('A HEAD response has no body, so the code does not try to read one.');
  });

  it('writes a promise chain that runs', async () => {
    const { code } = generateFetch(inputs({ style: 'then' }));
    expect(code).toMatch(/^fetch\(/);
    expect(code).toContain('  .then((data) => {');
    expect(code.endsWith('  .catch((error) => {\n    console.error(error);\n  });')).toBe(true);
    const call = await run(code);
    expect(call.logged).toEqual([{ received: true }]);
    const quiet = generateFetch(inputs({ style: 'then', response: 'none', checkStatus: false }));
    expect(quiet.code).not.toContain('response.ok');
    expect((await run(quiet.code)).logged).toEqual([200]);
  });

  it('throws on an HTTP error only when asked to', async () => {
    await expect(run(generateFetch(base).code, 404)).rejects.toThrow(
      'Request failed: 404 Not Found',
    );
    const lenient = generateFetch(inputs({ checkStatus: false }));
    await expect(run(lenient.code, 404)).resolves.toBeDefined();
  });

  it('sends form fields, repeated names included', async () => {
    const unique = await run(
      generateFetch(inputs({ bodyKind: 'form', body: 'name=Ada Lovelace\ncity=Zürich & co' })).code,
    );
    expect(String(unique.init?.body)).toBe('name=Ada+Lovelace&city=Z%C3%BCrich+%26+co');
    const repeated = generateFetch(inputs({ bodyKind: 'form', body: 'tag=a\ntag=b' }));
    expect(repeated.code).toContain("['tag', 'a'],");
    expect(String((await run(repeated.code)).init?.body)).toBe('tag=a&tag=b');
    expect(repeated.notes.join(' ')).not.toContain('Content-Type');
  });

  it('sends text as written and keeps a Content-Type the person gave', async () => {
    const text = "line 1\nit's 'quoted' \\ ✓";
    const call = await run(
      generateFetch(inputs({ bodyKind: 'text', body: text, headers: 'content-type: text/csv' }))
        .code,
    );
    expect(call.init?.body).toBe(text);
    expect(call.init?.headers).toEqual({ 'content-type': 'text/csv' });
  });

  it('sends large integers exactly, as the text written', async () => {
    const body = '{"id": 12345678901234567890}';
    const generated = generateFetch(inputs({ body }));
    expect((await run(generated.code)).init?.body).toBe('{"id":12345678901234567890}');
    expect(generated.notes.some((note) => note.includes('too large'))).toBe(true);
  });

  it('joins repeated headers and flags the ones a browser drops', () => {
    const { code, notes } = generateFetch(
      inputs({ headers: 'Accept: a\naccept: b\nCookie: s=1', bodyKind: 'none' }),
    );
    expect(code).toContain("'Accept': 'a, b',");
    expect(notes).toEqual([
      'Repeated headers were joined into one, since a headers object holds each name once: Accept.',
      'Browsers do not let a script set Cookie, and quietly send the request without it. Node.js and Deno send it as written.',
    ]);
  });

  it('reports a bad form in words', () => {
    expect(() => generateFetch(inputs({ url: 'not a url' }))).toThrow(ToolError);
    expect(() => generateFetch(inputs({ body: '{oops}' }))).toThrow('The body is not valid JSON.');
  });

  it('handles a very large body', () => {
    const items = Array.from({ length: 5000 }, (_, index) => ({
      id: index,
      name: `item ${index}`,
    }));
    const { code } = generateFetch(inputs({ body: JSON.stringify(items) }));
    expect(code.split('\n').length).toBeGreaterThan(20_000);
  });

  it('puts the code first in the readout, then the notes', () => {
    const readout = calculate(inputs({ method: 'GET' }));
    expect(readout.sections[0]?.kind).toBe('code');
    expect(readout.sections[1]).toMatchObject({ kind: 'note', tone: 'info' });
  });
});
