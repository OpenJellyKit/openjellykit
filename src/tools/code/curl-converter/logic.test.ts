import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { convertCurl } from './logic';
import { s } from './strings';

/*
 * Parsing and code generation are tested in src/engines/curl-command. These
 * tests cover what the tool adds: choosing the target and wording the notes.
 */

describe('convertCurl', () => {
  it('converts the sample to every target with no notes', () => {
    for (const target of ['fetch', 'axios', 'python', 'go', 'php'] as const) {
      const result = convertCurl(s.sample, { target });
      expect(result.notes).toEqual([]);
      expect(result.output).toContain('https://api.example.com/v1/orders?status=open');
      expect(result.output).toContain('Zoë Müller');
      expect(result.output).toContain('☕');
    }
  });

  it('writes the known fetch answer for a simple GET', () => {
    expect(
      convertCurl(`curl 'https://x.test/a?b=1' -H 'Accept: */*'`, { target: 'fetch' }),
    ).toEqual({
      output: [
        "const response = await fetch('https://x.test/a?b=1', {",
        '  headers: {',
        "    'Accept': '*/*',",
        '  },',
        '});',
        'console.log(response.status);',
        'console.log(await response.text());',
      ].join('\n'),
      notes: [],
    });
  });

  it('writes the known Python answer for form data', () => {
    expect(
      convertCurl('curl -d "a=1" -d "b=日本" https://x.test', { target: 'python' }).output,
    ).toBe(
      [
        'import requests',
        '',
        'response = requests.post(',
        "    'https://x.test',",
        '    headers={',
        "        'Content-Type': 'application/x-www-form-urlencoded',",
        '    },',
        "    data='a=1&b=日本'.encode('utf-8'),",
        '    allow_redirects=False,',
        ')',
        'print(response.status_code)',
        'print(response.text)',
      ].join('\n'),
    );
  });

  it('words every note', () => {
    const { notes } = convertCurl(
      `curl -x p:1 --frob -d @b.json -u bob --digest -H 'no colon' https://a.test https://b.test | jq`,
      { target: 'go' },
    );
    expect(notes).toEqual([
      s.moreCommands,
      s.ignoredOption('-x'),
      s.unknownOption('--frob'),
      s.readsFile('--data', 'b.json'),
      s.noPassword,
      s.otherAuth('--digest'),
      s.badHeader('no colon'),
      s.extraUrl('https://b.test'),
    ]);
    expect(s.readsFile('--data', 'b.json')).toBe(
      '--data reads "b.json" from disk, which this tool cannot do. Put that file\'s contents into the code yourself.',
    );
  });

  it('words what a target cannot express, once', () => {
    expect(convertCurl('curl -k https://x.test', { target: 'fetch' }).notes).toEqual([s.insecure]);
    expect(convertCurl('curl -k https://x.test', { target: 'python' }).notes).toEqual([]);
    expect(
      convertCurl(`curl -F 'a=@x.png;type=image/png' -F 'b=@y.png;type=image/png' https://x.test`, {
        target: 'go',
      }).notes,
    ).toEqual([s.partType]);
  });

  it('handles Unicode, an empty body and a very large body', () => {
    const big = 'é'.repeat(300_000);
    const result = convertCurl(`curl --data-raw '${big}' https://x.test`, { target: 'php' });
    expect(result.output).toContain(big);
    expect(convertCurl(`curl --data-raw '' https://x.test`, { target: 'fetch' }).output).toContain(
      "  body: '',",
    );
  });

  it("passes the engine's messages through", () => {
    expect(() => convertCurl('wget https://x.test', { target: 'fetch' })).toThrow(ToolError);
    expect(() => convertCurl('curl', { target: 'fetch' })).toThrow('The command has no URL.');
  });
});
