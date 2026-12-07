import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { defaultValues, isVisible } from '@/lib/fields';
import { generateAxios } from './axios';
import { generateHttpie } from './httpie';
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

/*
 * Axios. The Axios Code Generator route is this tool opened on these values (its preset), so they
 * are what its page starts from.
 */
const axiosBase: Inputs = {
  ...base,
  target: 'axios',
  url: 'https://api.example.com/v1/customers',
  headers: 'Authorization: Bearer YOUR_TOKEN',
  body: '{\n  "name": "Ada Lovelace",\n  "email": "ada@example.com",\n  "plan": "team",\n  "seats": 5\n}',
};

function axiosInputs(overrides: Partial<Inputs>): Inputs {
  return { ...axiosBase, loading: 'global', ...overrides };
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
async function runAxios(source: string): Promise<{ config: Config; logged: unknown[] }> {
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
    expect(generateAxios(axiosBase).code).toBe(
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
      const { config, logged } = await runAxios(generateAxios(axiosInputs({ call })).code);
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
    const { code } = generateAxios(axiosInputs({ call: 'config', method: 'PUT' }));
    expect(code).toContain(
      "axios({\n  method: 'put',\n  url: 'https://api.example.com/v1/customers',",
    );
    expect(code).toContain('\n  data,\n})');
  });

  it('writes a plain GET without a config object', async () => {
    const { code } = generateAxios(axiosInputs({ method: 'GET', headers: '', bodyKind: 'none' }));
    expect(code).toBe(
      "const response = await axios.get('https://api.example.com/v1/customers');\nconsole.log(response.data);",
    );
    expect((await runAxios(code)).config).toEqual({
      method: 'get',
      url: 'https://api.example.com/v1/customers',
    });
  });

  it('passes null for a POST with headers but no body', async () => {
    const { code } = generateAxios(axiosInputs({ bodyKind: 'none' }));
    expect(code).toContain("axios.post('https://api.example.com/v1/customers', null, {");
    expect((await runAxios(code)).config.data).toBeUndefined();
  });

  it('puts the body of a DELETE in the config, and warns about one on GET', async () => {
    const remove = generateAxios(axiosInputs({ method: 'DELETE' }));
    expect(remove.notes).toEqual([]);
    expect((await runAxios(remove.code)).config.data).toMatchObject({ seats: 5 });
    const get = generateAxios(axiosInputs({ method: 'GET' }));
    expect(get.notes[0]).toBe(
      'Browsers send no body with GET, so Axios drops it there; Node.js sends it. Many servers ignore a GET body either way.',
    );
  });

  it('writes a promise chain that runs', async () => {
    const { code } = generateAxios(axiosInputs({ style: 'then' }));
    expect(code).toContain('  .then((response) => {\n    console.log(response.data);\n  })');
    expect((await runAxios(code)).logged).toEqual([{ saved: true }]);
  });

  it('sends form fields as URLSearchParams, repeated names included', async () => {
    const unique = await runAxios(
      generateAxios(axiosInputs({ bodyKind: 'form', body: 'city=Zürich & co\nnote=a=b' })).code,
    );
    expect(String(unique.config.data)).toBe('city=Z%C3%BCrich+%26+co&note=a%3Db');
    const repeated = await runAxios(
      generateAxios(axiosInputs({ bodyKind: 'form', body: 'id=1\nid=2' })).code,
    );
    expect(String(repeated.config.data)).toBe('id=1&id=2');
  });

  it('labels a text body unless the person did', async () => {
    const text = "it's ✓\nline two";
    const plain = generateAxios(axiosInputs({ bodyKind: 'text', body: text, headers: '' }));
    expect(plain.notes).toEqual([
      'A Content-Type: text/plain header is added so the server is told what the text is.',
    ]);
    const sent = await runAxios(plain.code);
    expect(sent.config.data).toBe(text);
    expect(sent.config.headers).toEqual({ 'Content-Type': 'text/plain' });
    const labelled = generateAxios(
      axiosInputs({ bodyKind: 'text', body: 'a,b', headers: 'content-type: text/csv' }),
    );
    expect(labelled.notes).toEqual([]);
  });

  it('sends JSON it cannot rebuild exactly as text', async () => {
    for (const body of ['{"id": 12345678901234567891}', '"just a string"', '42']) {
      const generated = generateAxios(axiosInputs({ body, headers: '' }));
      const { config } = await runAxios(generated.code);
      expect(config.data).toBe(body.replace(': ', ':'));
      expect(config.headers).toEqual({ 'Content-Type': 'application/json' });
      expect(generated.notes).toHaveLength(1);
    }
  });

  it('keeps Unicode and a __proto__ key through the code', async () => {
    const body = '{"__proto__":{"admin":true},"名前":"Zoë 👋","q":"it\'s"}';
    const { config } = await runAxios(generateAxios(axiosInputs({ body })).code);
    expect(JSON.stringify(config.data)).toBe(JSON.stringify(JSON.parse(body)));
  });

  it('joins repeated headers and flags the ones a browser drops', () => {
    const { notes } = generateAxios(axiosInputs({ headers: 'X-A: 1\nx-a: 2\nHost: example.com' }));
    expect(notes).toEqual([
      'Repeated headers were joined into one, since a headers object holds each name once: X-A.',
      'Browsers do not let a script set Host, and quietly send the request without it. Node.js sends it as written.',
    ]);
  });

  it('reports a bad form in words', () => {
    expect(() => generateAxios(axiosInputs({ url: '' }))).toThrow(
      'Enter the address the request goes to.',
    );
    expect(() => generateAxios(axiosInputs({ headers: 'nope' }))).toThrow(
      'Header line 1 has no colon between name and value.',
    );
  });

  it('puts the code first in the readout', () => {
    expect(calculate(axiosBase).sections).toHaveLength(1);
    expect(calculate(axiosBase).sections[0]?.kind).toBe('code');
  });
});

/*
 * HTTPie. The HTTPie Command Generator route is this tool opened on these values (its preset).
 */
const httpieBase: Inputs = {
  ...base,
  target: 'httpie',
  url: 'https://api.example.com/v1/tickets?notify=true',
  headers: 'Authorization: Bearer YOUR_TOKEN\nX-Request-Id: 7f3a9c',
  body: '{\n  "title": "Printer on floor 3 is offline",\n  "priority": 2,\n  "tags": ["hardware", "office"]\n}',
};

function httpieInputs(overrides: Partial<Inputs>): Inputs {
  return { ...httpieBase, ...overrides };
}

/**
 * Splits a command the way a POSIX shell does for what this tool writes:
 * single quotes, backslash-newline continuations and plain words. The
 * independent check that the quoting delivers each argument intact.
 */
function shellWords(command: string): string[] {
  const words: string[] = [];
  let current: string | null = null;
  for (let index = 0; index < command.length; index++) {
    const char = command[index] ?? '';
    if (char === '\\' && command[index + 1] === '\n') {
      index++;
    } else if (char === "'") {
      const end = command.indexOf("'", index + 1);
      current = (current ?? '') + command.slice(index + 1, end);
      index = end;
    } else if (char === '\\') {
      current = (current ?? '') + (command[++index] ?? '');
    } else if (char === ' ' || char === '\n') {
      if (current !== null) words.push(current);
      current = null;
    } else current = (current ?? '') + char;
  }
  if (current !== null) words.push(current);
  return words;
}

describe('generateHttpie', () => {
  it('writes the default request exactly', () => {
    expect(generateHttpie(httpieBase).code).toBe(
      [
        'http POST \\',
        "  'https://api.example.com/v1/tickets?notify=true' \\",
        "  'Authorization:Bearer YOUR_TOKEN' \\",
        '  X-Request-Id:7f3a9c \\',
        "  'title=Printer on floor 3 is offline' \\",
        '  priority:=2 \\',
        '  \'tags:=["hardware","office"]\'',
      ].join('\n'),
    );
    expect(generateHttpie(httpieBase).notes).toEqual([]);
  });

  it('writes one line when asked, with the same words', () => {
    const single = generateHttpie(httpieInputs({ multiline: false })).code;
    expect(single).not.toContain('\n');
    expect(shellWords(single)).toEqual(shellWords(generateHttpie(httpieBase).code));
  });

  it('adds the options in a fixed order', () => {
    const words = shellWords(
      generateHttpie(httpieInputs({ verbose: true, follow: true, offline: true, bodyKind: 'none' }))
        .code,
    );
    expect(words.slice(0, 6)).toEqual([
      'http',
      '--verbose',
      '--follow',
      '--offline',
      'POST',
      'https://api.example.com/v1/tickets?notify=true',
    ]);
  });

  it('quotes awkward values so the shell hands them over intact', () => {
    const words = shellWords(
      generateHttpie(
        httpieInputs({
          headers: "X-Note: it's $HOME & `whoami`\nX-Empty:\nX-Eq: =start",
          body: '{"msg":"Zoë 👋 \\"hi\\" it\'s","n":null,"ok":true}',
        }),
      ).code,
    );
    expect(words.slice(3)).toEqual([
      "X-Note:it's $HOME & `whoami`",
      'X-Empty;',
      'X-Eq:\\=start',
      'msg=Zoë 👋 "hi" it\'s',
      'n:=null',
      'ok:=true',
    ]);
  });

  it('passes JSON whole when items cannot express it', () => {
    for (const body of [
      '[1, 2]',
      '{"a b": 1}',
      '{"user[name]": "x"}',
      '{"id": 12345678901234567890}',
      '{"path": "@etc/passwd"}',
      '{}',
    ]) {
      const { code, notes } = generateHttpie(httpieInputs({ body, headers: '' }));
      const words = shellWords(code);
      expect(words.slice(1, 3)).toEqual(['--raw', body.replace(/ (?=[\d"[\]])/g, '')]);
      expect(words).toContain('Content-Type:application/json');
      expect(notes[0]).toContain('--raw');
    }
  });

  it('sends a form with --form, or encoded when a field would confuse HTTPie', () => {
    const plain = shellWords(
      generateHttpie(httpieInputs({ bodyKind: 'form', body: 'name=Ada Lovelace\ncity=Zürich' }))
        .code,
    );
    expect(plain[1]).toBe('--form');
    expect(plain.slice(-2)).toEqual(['name=Ada Lovelace', 'city=Zürich']);

    const awkward = generateHttpie(
      httpieInputs({ bodyKind: 'form', body: 'a:b=1\nnote=@home', headers: '' }),
    );
    const words = shellWords(awkward.code);
    expect(words.slice(1, 3)).toEqual(['--raw', 'a%3Ab=1&note=%40home']);
    expect(words).toContain('Content-Type:application/x-www-form-urlencoded');
  });

  it('sends text with --raw and keeps a Content-Type the person gave', () => {
    const text = "line one\nit's ✓";
    const { code, notes } = generateHttpie(
      httpieInputs({ bodyKind: 'text', body: text, headers: 'content-type: text/csv' }),
    );
    expect(shellWords(code).slice(1, 3)).toEqual(['--raw', text]);
    expect(code).not.toContain('Content-Type');
    expect(notes).toEqual(['The text is passed with --raw, which needs HTTPie 3.0 or later.']);
  });

  it('keeps a body on GET, which HTTPie sends', () => {
    expect(shellWords(generateHttpie(httpieInputs({ method: 'GET' })).code)).toContain(
      'priority:=2',
    );
  });

  it('writes a bare GET on one line', () => {
    expect(
      generateHttpie(
        httpieInputs({ method: 'GET', url: 'https://example.com', headers: '', bodyKind: 'none' }),
      ).code,
    ).toBe('http GET https://example.com/');
  });

  it('warns about a backslash in a header value', () => {
    expect(generateHttpie(httpieInputs({ headers: 'X-Path: C:\\temp' })).notes).toEqual([
      'The X-Path header contains a backslash, which HTTPie reads as an escape before : = @ or ;. Check that the value arrives as you meant.',
    ]);
  });

  it('reports a bad form in words', () => {
    expect(() => generateHttpie(httpieInputs({ url: 'mailto:a@b.c' }))).toThrow(
      'Only http and https addresses can be requested; this one starts with mailto.',
    );
  });

  it('handles a very large body', () => {
    const body = JSON.stringify({ items: Array.from({ length: 20_000 }, (_, index) => index) });
    expect(generateHttpie(httpieInputs({ body })).code.length).toBeGreaterThan(100_000);
  });

  it('puts the command first in the readout', () => {
    expect(calculate(httpieBase).sections[0]).toMatchObject({ kind: 'code', title: 'Shell' });
  });
});

describe('one form, three ways to write it', () => {
  it('starts on fetch()', () => {
    expect(base.target).toBe('fetch');
    expect(calculate(base).sections[0]).toMatchObject({ kind: 'code', title: 'JavaScript' });
  });

  it('writes the same request for whichever client is chosen', () => {
    const request = inputs({ method: 'PUT', url: 'https://api.example.com/v1/orders/7' });
    const text = (target: Inputs['target']) => {
      const section = calculate({ ...request, target }).sections[0];
      return section?.kind === 'code' ? section.text : '';
    };
    expect(text('fetch')).toBe(generateFetch(request).code);
    expect(text('axios')).toBe(generateAxios(request).code);
    expect(text('httpie')).toBe(generateHttpie(request).code);
    expect(text('fetch')).toContain("fetch('https://api.example.com/v1/orders/7'");
    expect(text('axios')).toContain("axios.put('https://api.example.com/v1/orders/7'");
    expect(text('httpie')).toMatch(/^http PUT /);
  });

  it('leaves each client its own options and ignores the others’', () => {
    // Options of the clients not chosen stay in the form's values; they must not leak into the code.
    const everything = inputs({ verbose: true, follow: true, offline: true, call: 'config' });
    expect(generateFetch(everything).code).toBe(generateFetch(base).code);
    const quiet = inputs({ target: 'httpie', checkStatus: false, response: 'none', style: 'then' });
    expect(generateHttpie(quiet).code).toBe(generateHttpie({ ...base, target: 'httpie' }).code);
  });

  it('shows every field of one client and none of another’s', () => {
    const shown = (target: Inputs['target']) =>
      Object.entries(fields)
        .filter(([, definition]) => isVisible(definition, { ...base, target }))
        .map(([name]) => name);
    const shared = ['target', 'method', 'url', 'headers', 'bodyKind', 'body'];
    expect(shown('fetch')).toEqual([...shared, 'style', 'response', 'checkStatus']);
    expect(shown('axios')).toEqual([...shared, 'call', 'style', 'loading']);
    expect(shown('httpie')).toEqual([...shared, 'multiline', 'verbose', 'follow', 'offline']);
  });
});
