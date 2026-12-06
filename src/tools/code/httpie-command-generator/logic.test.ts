import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { calculate, generateHttpie } from './logic';
import { fields, type Inputs } from './options';

const base: Inputs = defaultValues(fields);

function inputs(overrides: Partial<Inputs>): Inputs {
  return { ...base, ...overrides };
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
    expect(generateHttpie(base).code).toBe(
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
    expect(generateHttpie(base).notes).toEqual([]);
  });

  it('writes one line when asked, with the same words', () => {
    const single = generateHttpie(inputs({ multiline: false })).code;
    expect(single).not.toContain('\n');
    expect(shellWords(single)).toEqual(shellWords(generateHttpie(base).code));
  });

  it('adds the options in a fixed order', () => {
    const words = shellWords(
      generateHttpie(inputs({ verbose: true, follow: true, offline: true, bodyKind: 'none' })).code,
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
        inputs({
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
      const { code, notes } = generateHttpie(inputs({ body, headers: '' }));
      const words = shellWords(code);
      expect(words.slice(1, 3)).toEqual(['--raw', body.replace(/ (?=[\d"[\]])/g, '')]);
      expect(words).toContain('Content-Type:application/json');
      expect(notes[0]).toContain('--raw');
    }
  });

  it('sends a form with --form, or encoded when a field would confuse HTTPie', () => {
    const plain = shellWords(
      generateHttpie(inputs({ bodyKind: 'form', body: 'name=Ada Lovelace\ncity=Zürich' })).code,
    );
    expect(plain[1]).toBe('--form');
    expect(plain.slice(-2)).toEqual(['name=Ada Lovelace', 'city=Zürich']);

    const awkward = generateHttpie(
      inputs({ bodyKind: 'form', body: 'a:b=1\nnote=@home', headers: '' }),
    );
    const words = shellWords(awkward.code);
    expect(words.slice(1, 3)).toEqual(['--raw', 'a%3Ab=1&note=%40home']);
    expect(words).toContain('Content-Type:application/x-www-form-urlencoded');
  });

  it('sends text with --raw and keeps a Content-Type the person gave', () => {
    const text = "line one\nit's ✓";
    const { code, notes } = generateHttpie(
      inputs({ bodyKind: 'text', body: text, headers: 'content-type: text/csv' }),
    );
    expect(shellWords(code).slice(1, 3)).toEqual(['--raw', text]);
    expect(code).not.toContain('Content-Type');
    expect(notes).toEqual(['The text is passed with --raw, which needs HTTPie 3.0 or later.']);
  });

  it('keeps a body on GET, which HTTPie sends', () => {
    expect(shellWords(generateHttpie(inputs({ method: 'GET' })).code)).toContain('priority:=2');
  });

  it('writes a bare GET on one line', () => {
    expect(
      generateHttpie(
        inputs({ method: 'GET', url: 'https://example.com', headers: '', bodyKind: 'none' }),
      ).code,
    ).toBe('http GET https://example.com/');
  });

  it('warns about a backslash in a header value', () => {
    expect(generateHttpie(inputs({ headers: 'X-Path: C:\\temp' })).notes).toEqual([
      'The X-Path header contains a backslash, which HTTPie reads as an escape before : = @ or ;. Check that the value arrives as you meant.',
    ]);
  });

  it('reports a bad form in words', () => {
    expect(() => generateHttpie(inputs({ url: 'mailto:a@b.c' }))).toThrow(
      'Only http and https addresses can be requested; this one starts with mailto.',
    );
  });

  it('handles a very large body', () => {
    const body = JSON.stringify({ items: Array.from({ length: 20_000 }, (_, index) => index) });
    expect(generateHttpie(inputs({ body })).code.length).toBeGreaterThan(100_000);
  });

  it('puts the command first in the readout', () => {
    expect(calculate(base).sections[0]).toMatchObject({ kind: 'code', title: 'Shell' });
  });
});
