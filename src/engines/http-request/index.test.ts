import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  browserForbiddenHeaders,
  browserSendsBody,
  findHeader,
  hasUnsafeIntegers,
  jsKey,
  jsString,
  jsonToJs,
  mergeHeaders,
  minifyJson,
  parseBody,
  parseHeaders,
  parseRequest,
  parseUrl,
  shellQuote,
} from './index';

function message(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(ToolError);
    return (error as Error).message;
  }
  throw new Error('expected a ToolError');
}

describe('parseUrl', () => {
  it('returns the address as a browser sends it', () => {
    expect(parseUrl('  https://api.example.com/v1/items?q=a b  ')).toBe(
      'https://api.example.com/v1/items?q=a%20b',
    );
    expect(parseUrl('http://EXAMPLE.com')).toBe('http://example.com/');
    expect(parseUrl('https://bücher.example/straße')).toBe(
      'https://xn--bcher-kva.example/stra%C3%9Fe',
    );
  });

  it('says what is wrong with an address it cannot use', () => {
    expect(message(() => parseUrl('   '))).toBe('Enter the address the request goes to.');
    expect(message(() => parseUrl('example.com/path'))).toBe(
      'That address could not be read as a URL.',
    );
    expect(message(() => parseUrl('ftp://example.com/file'))).toBe(
      'Only http and https addresses can be requested; this one starts with ftp.',
    );
  });
});

describe('parseHeaders', () => {
  it('reads one header per line and skips blank lines', () => {
    expect(parseHeaders('Accept: application/json\n\r\nX-Note:  a: b  \nEmpty:')).toEqual([
      { name: 'Accept', value: 'application/json' },
      { name: 'X-Note', value: 'a: b' },
      { name: 'Empty', value: '' },
    ]);
    expect(parseHeaders('')).toEqual([]);
  });

  it('names the line or header that is wrong', () => {
    expect(message(() => parseHeaders('Accept: */*\nno colon here'))).toBe(
      'Header line 2 has no colon between name and value.',
    );
    expect(message(() => parseHeaders(':authority: example.com'))).toBe(
      'Header line 1 has no colon between name and value.',
    );
    expect(message(() => parseHeaders('Bad Name: x'))).toBe(
      '“Bad Name” is not a valid header name.',
    );
    expect(message(() => parseHeaders('Façade: x'))).toBe('“Façade” is not a valid header name.');
  });
});

describe('parseBody', () => {
  it('treats no kind or an empty body as no body', () => {
    expect(parseBody('none', '{"a":1}')).toBeNull();
    expect(parseBody('json', '  \n')).toBeNull();
  });

  it('keeps text exactly', () => {
    expect(parseBody('text', ' héllo 👋\n')).toEqual({ kind: 'text', text: ' héllo 👋\n' });
  });

  it('reads form fields one per line, values as written', () => {
    expect(parseBody('form', 'name=Ada Lovelace\n\nnote=a=b&c\nflag')).toEqual({
      kind: 'form',
      fields: [
        ['name', 'Ada Lovelace'],
        ['note', 'a=b&c'],
        ['flag', ''],
      ],
    });
    expect(message(() => parseBody('form', '=orphan'))).toBe(
      'The form field “=orphan” has no name before its = sign.',
    );
  });

  it('checks JSON and refuses runaway nesting', () => {
    expect(parseBody('json', '{"a":[1,2]}')).toEqual({
      kind: 'json',
      raw: '{"a":[1,2]}',
      value: { a: [1, 2] },
    });
    expect(message(() => parseBody('json', '{"a":}'))).toBe('The body is not valid JSON.');
    expect(message(() => parseBody('json', '['.repeat(201) + ']'.repeat(201)))).toBe(
      'The JSON body nests more than 200 levels deep.',
    );
    expect(parseBody('json', '['.repeat(200) + ']'.repeat(200))?.kind).toBe('json');
  });
});

describe('parseRequest', () => {
  it('puts the parts together', () => {
    expect(
      parseRequest({
        method: 'POST',
        url: 'https://example.com/a',
        headers: 'X-Id: 7',
        bodyKind: 'text',
        body: 'hi',
      }),
    ).toEqual({
      method: 'POST',
      url: 'https://example.com/a',
      headers: [{ name: 'X-Id', value: '7' }],
      body: { kind: 'text', text: 'hi' },
    });
  });
});

describe('headers', () => {
  it('finds a header without regard to case', () => {
    const headers = parseHeaders('content-type: text/csv');
    expect(findHeader(headers, 'Content-Type')).toBe('text/csv');
    expect(findHeader(headers, 'Accept')).toBeUndefined();
  });

  it('joins repeated headers, cookies with semicolons', () => {
    const { headers, merged } = mergeHeaders(
      parseHeaders('Accept: a\ncookie: x=1\nACCEPT: b\nCookie: y=2\nX: 1'),
    );
    expect(headers).toEqual([
      { name: 'Accept', value: 'a, b' },
      { name: 'cookie', value: 'x=1; y=2' },
      { name: 'X', value: '1' },
    ]);
    expect(merged).toEqual(['Accept', 'cookie']);
  });

  it('lists the headers a browser will not send', () => {
    expect(
      browserForbiddenHeaders(
        parseHeaders('Host: a\nAccept: b\nCookie: c\nSec-Fetch-Mode: d\nProxy-Authorization: e'),
      ),
    ).toEqual(['Host', 'Cookie', 'Sec-Fetch-Mode', 'Proxy-Authorization']);
  });

  it('knows which methods a browser sends a body with', () => {
    expect(browserSendsBody('GET')).toBe(false);
    expect(browserSendsBody('HEAD')).toBe(false);
    expect(browserSendsBody('DELETE')).toBe(true);
  });
});

describe('JavaScript literals', () => {
  it('quotes strings so that they read back the same', () => {
    const tricky = `it's a \\ "test"\n\t\u0000  é 👋`;
    const literal = jsString(tricky);
    expect(literal).toBe(`'it\\'s a \\\\ "test"\\n\\t\\u0000\\u2028 é 👋'`);
    // A JavaScript single-quoted string is JSON once its quotes are swapped.
    const asJson = `"${literal.slice(1, -1).replace(/\\'/g, "'").replace(/"/g, '\\"')}"`;
    expect(JSON.parse(asJson)).toBe(tricky);
  });

  it('writes keys bare where it can and never as a prototype setter', () => {
    expect(jsKey('name')).toBe('name');
    expect(jsKey('content-type')).toBe("'content-type'");
    expect(jsKey('Accept', true)).toBe("'Accept'");
    expect(jsKey('__proto__')).toBe("['__proto__']");
  });

  it('rewrites JSON as an indented literal, digits untouched', () => {
    expect(jsonToJs('{"a":1,"b-c":[true,null,{}],"d":[],"big":12345678901234567890}')).toBe(
      "{\n  a: 1,\n  'b-c': [\n    true,\n    null,\n    {},\n  ],\n  d: [],\n  big: 12345678901234567890,\n}",
    );
    expect(jsonToJs('"x"')).toBe("'x'");
    expect(jsonToJs('[1]', '  ')).toBe('[\n    1,\n  ]');
    expect(jsonToJs('{"__proto__":{"admin":true}}')).toBe(
      "{\n  ['__proto__']: {\n    admin: true,\n  },\n}",
    );
    expect(jsonToJs('{"emoji 👋":"ü\\"x\\u2028"}')).toBe("{\n  'emoji 👋': 'ü\"x\\u2028',\n}");
  });

  it('minifies without touching strings', () => {
    expect(minifyJson('{ "a b" : [ 1 , 2.50 ] }\n')).toBe('{"a b":[1,2.50]}');
  });

  it('spots integers JavaScript would round', () => {
    expect(hasUnsafeIntegers('{"id":9007199254740993}')).toBe(true);
    expect(hasUnsafeIntegers('{"id":9007199254740991,"x":1e400,"s":"99999999999999999999"}')).toBe(
      false,
    );
  });
});

describe('shellQuote', () => {
  it('leaves plain arguments bare and quotes the rest', () => {
    expect(shellQuote('https://example.com/a')).toBe('https://example.com/a');
    expect(shellQuote('name=Ada')).toBe('name=Ada');
    expect(shellQuote('a b')).toBe("'a b'");
    expect(shellQuote("it's")).toBe("'it'\\''s'");
    expect(shellQuote('$HOME')).toBe("'$HOME'");
    expect(shellQuote('')).toBe("''");
    expect(shellQuote('https://x.test/?a=1&b=2')).toBe("'https://x.test/?a=1&b=2'");
  });

  it('quotes a word starting with =, which zsh would expand to a command path', () => {
    expect(shellQuote('=ls')).toBe("'=ls'");
    expect(shellQuote('a=ls')).toBe('a=ls');
  });
});
