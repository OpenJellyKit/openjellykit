import { describe, expect, it } from 'vitest';
import { parseCurl, splitCommand } from '@/engines/curl-command';
import { defaultValues } from '@/lib/fields';
import { buildRequest, generateCurl, multilineOrNull, readHeaders } from './logic';
import { fields, type CurlGeneratorOptions } from './options';

const defaults = defaultValues(fields) as CurlGeneratorOptions;

function options(changes: Partial<CurlGeneratorOptions>): CurlGeneratorOptions {
  return { ...defaults, ...changes };
}

function messageOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error('expected an error');
}

describe('generateCurl', () => {
  it('writes the default request', () => {
    expect(generateCurl(defaults)).toBe(
      "curl 'https://api.example.com/v1/items?limit=10' -H 'Accept: application/json'",
    );
    expect(generateCurl(defaults, true)).toBe(
      "curl 'https://api.example.com/v1/items?limit=10' \\\n  -H 'Accept: application/json'",
    );
  });

  it('writes a JSON POST with every option', () => {
    const command = generateCurl(
      options({
        method: 'POST',
        url: 'https://api.example.com/v1/notes',
        headers: '',
        bodyType: 'json',
        body: '{"text":"it\'s $5 \\\\ «ok» 😀"}',
        auth: 'basic',
        user: 'ann',
        password: "p'w:1",
        followRedirects: true,
        compressed: true,
        insecure: true,
        timeout: 15,
      }),
    );
    expect(command).toBe(
      [
        'curl https://api.example.com/v1/notes',
        "-H 'Content-Type: application/json'",
        "-u 'ann:p'\\''w:1'",
        `--data-raw '{"text":"it'\\''s $5 \\\\ «ok» 😀"}'`,
        '-L -k --compressed -m 15',
      ].join(' '),
    );
  });

  it('is read back by bash rules to exactly the request it describes', () => {
    const chosen = options({
      method: 'PATCH',
      headers: 'X-Quote: it\'s "fine"\nX-Dollar: $HOME `whoami`\nX-Empty:',
      bodyType: 'text',
      body: "line one\nline 'two' \\ $PATH\n@not-a-file",
      auth: 'bearer',
      token: 'abc.def',
    });
    for (const multiline of [false, true]) {
      expect(parseCurl(generateCurl(chosen, multiline)).request).toEqual(buildRequest(chosen));
    }
    const words = splitCommand(generateCurl(chosen)).words;
    expect(words).toContain('X-Quote: it\'s "fine"');
    expect(words).toContain("line one\nline 'two' \\ $PATH\n@not-a-file");
  });

  it('url-encodes form fields through curl', () => {
    const chosen = options({ method: 'POST', bodyType: 'form', body: 'q=a b&c\n\nname=Zoë\nflag' });
    expect(generateCurl(chosen)).toBe(
      "curl 'https://api.example.com/v1/items?limit=10' -H 'Accept: application/json' --data-urlencode 'q=a b&c' --data-urlencode 'name=Zoë' --data-urlencode flag=",
    );
    expect(parseCurl(generateCurl(chosen)).request.body).toEqual({
      kind: 'raw',
      text: 'q=a%20b%26c&name=Zo%C3%AB&flag=',
    });
  });

  it('chooses -X and --head only when needed', () => {
    expect(generateCurl(options({ method: 'HEAD', headers: '' }))).toBe(
      "curl --head 'https://api.example.com/v1/items?limit=10'",
    );
    expect(generateCurl(options({ method: 'DELETE', headers: '' }))).toBe(
      "curl -X DELETE 'https://api.example.com/v1/items?limit=10'",
    );
    expect(generateCurl(options({ method: 'POST', headers: '' }))).toBe(
      "curl -X POST 'https://api.example.com/v1/items?limit=10'",
    );
    expect(
      generateCurl(options({ method: 'POST', bodyType: 'text', body: 'x', headers: '' })),
    ).toBe(
      "curl 'https://api.example.com/v1/items?limit=10' -H 'Content-Type: text/plain; charset=utf-8' --data-raw x",
    );
  });

  it('ignores a body for GET and an empty body', () => {
    expect(generateCurl(options({ bodyType: 'json', body: '{bad' }))).toBe(generateCurl(defaults));
    expect(
      generateCurl(options({ method: 'PUT', bodyType: 'json', body: '  ', headers: '' })),
    ).toBe("curl -X PUT 'https://api.example.com/v1/items?limit=10'");
  });

  it('keeps a Content-Type you set', () => {
    const chosen = options({
      method: 'POST',
      headers: 'content-type: application/vnd.api+json',
      bodyType: 'json',
      body: '{}',
    });
    expect(buildRequest(chosen).headers).toEqual([
      { name: 'content-type', value: 'application/vnd.api+json' },
    ]);
  });

  it('normalises the URL, including Unicode hosts and paths', () => {
    expect(buildRequest(options({ url: '  https://例え.jp/パス?q=a b ' })).url).toBe(
      'https://xn--r8jz45g.jp/%E3%83%91%E3%82%B9?q=a%20b',
    );
    expect(buildRequest(options({ url: 'http://localhost:8080' })).url).toBe(
      'http://localhost:8080/',
    );
  });

  it('handles a very large body', () => {
    const body = JSON.stringify({ data: 'x'.repeat(150_000) });
    const command = generateCurl(options({ method: 'POST', bodyType: 'json', body }));
    expect(splitCommand(command).words).toContain(body);
  });

  it('explains every refusal', () => {
    expect(messageOf(() => generateCurl(options({ url: ' ' })))).toBe(
      'Enter the address to request.',
    );
    expect(messageOf(() => generateCurl(options({ url: 'example.com' })))).toBe(
      'That is not a complete http or https address.',
    );
    expect(messageOf(() => generateCurl(options({ url: 'ftp://example.com' })))).toBe(
      'That is not a complete http or https address.',
    );
    expect(messageOf(() => readHeaders('Accept: */*\n\nBad Header: x'))).toBe(
      'Header line 3 ("Bad Header: x") is not in the form Name: value.',
    );
    expect(messageOf(() => readHeaders('no colon'))).toBe(
      'Header line 1 ("no colon") is not in the form Name: value.',
    );
    expect(
      messageOf(() => generateCurl(options({ method: 'POST', bodyType: 'form', body: 'a=1\n=2' }))),
    ).toBe('Body line 2 has no field name before the =.');
    expect(
      messageOf(() => generateCurl(options({ method: 'POST', bodyType: 'json', body: '{"a":' }))),
    ).toMatch(/^The body is not valid JSON: /);
    expect(messageOf(() => generateCurl(options({ auth: 'basic' })))).toBe(
      'Enter a user name for basic authentication.',
    );
    expect(messageOf(() => generateCurl(options({ auth: 'basic', user: 'a:b' })))).toBe(
      'A user name for basic authentication cannot contain a colon (:).',
    );
    expect(messageOf(() => generateCurl(options({ auth: 'bearer', token: ' ' })))).toBe(
      'Enter the bearer token.',
    );
    expect(
      messageOf(() =>
        generateCurl(options({ auth: 'bearer', token: 't', headers: 'Authorization: x' })),
      ),
    ).toBe('There is an Authorization header and an authentication choice. Keep only one of them.');
  });

  it('gives no multi-line form for options that cannot be built', () => {
    expect(multilineOrNull(options({ url: '' }))).toBeNull();
    expect(multilineOrNull(defaults)).toBe(generateCurl(defaults, true));
  });

  it('is safe with a header called __proto__', () => {
    expect(readHeaders('__proto__: 1')).toEqual([{ name: '__proto__', value: '1' }]);
  });
});
