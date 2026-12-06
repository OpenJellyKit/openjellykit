import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { GROWTH_TIMEOUT, measureGrowth } from '@/lib/growth';
import {
  curlUrlEncode,
  emitAxios,
  emitCode,
  emitCurl,
  emitFetch,
  emitGo,
  emitPhp,
  emitPython,
  parseCurl,
  quoteGo,
  quoteJs,
  quotePhp,
  quoteShell,
  splitCommand,
  TARGETS,
  type CurlRequest,
} from '.';

function messageOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    expect(error).toBeInstanceOf(ToolError);
    return (error as Error).message;
  }
  throw new Error('expected a ToolError');
}

const base: CurlRequest = {
  method: 'GET',
  url: 'https://api.example.com/items',
  headers: [],
  body: null,
  auth: null,
  followRedirects: false,
  insecure: false,
  compressed: false,
  timeoutSeconds: null,
};

describe('splitCommand (answers checked against bash)', () => {
  it('handles single, double and ANSI-C quotes, escapes and continuations', () => {
    // bash: printf '[%s]' a 'b c' "d \"e\" \$f" $'g\nh' i\ j  →  [a][b c][d "e" $f][g\nh][i j]
    expect(splitCommand(`a 'b c' "d \\"e\\" \\$f" $'g\\nh' i\\ j`).words).toEqual([
      'a',
      'b c',
      'd "e" $f',
      'g\nh',
      'i j',
    ]);
    expect(splitCommand('curl \\\n  -s \\\r\n  url').words).toEqual(['curl', '-s', 'url']);
    expect(splitCommand(`'it'\\''s'`).words).toEqual(["it's"]);
    expect(splitCommand(`"a\\b" "x\\\ny"`).words).toEqual(['a\\b', 'xy']);
    expect(splitCommand(`''`).words).toEqual(['']);
  });

  it('reads ANSI-C byte escapes as UTF-8', () => {
    // bash: printf '%s' $'\xc3\xa9\u00e9\U0001F600\101\t' | xxd
    expect(splitCommand(`$'\\xc3\\xa9\\u00e9\\U0001F600\\101\\t'`).words).toEqual(['éé😀A\t']);
    expect(splitCommand(`$'it\\'s'`).words).toEqual(["it's"]);
  });

  it('keeps Unicode and astral characters intact', () => {
    expect(splitCommand(`curl 'https://例え.jp/?q=日本' -d 😀\\😀`).words).toEqual([
      'curl',
      'https://例え.jp/?q=日本',
      '-d',
      '😀😀',
    ]);
  });

  it('stops at the first operator and drops a fd redirect', () => {
    expect(splitCommand('curl a | jq .')).toEqual({ words: ['curl', 'a'], truncated: true });
    expect(splitCommand('curl a && echo ok').truncated).toBe(true);
    expect(splitCommand('curl a;')).toEqual({ words: ['curl', 'a'], truncated: false });
    expect(splitCommand('curl a 2>/dev/null')).toEqual({ words: ['curl', 'a'], truncated: false });
    expect(splitCommand('curl a # a comment\n').words).toEqual(['curl', 'a']);
    expect(splitCommand('curl a#b').words).toEqual(['curl', 'a#b']);
  });

  it('reports unclosed quotes', () => {
    expect(messageOf(() => splitCommand(`curl 'abc`))).toBe(
      "A single quote (') is opened but never closed.",
    );
    expect(messageOf(() => splitCommand(`curl "abc`))).toBe(
      'A double quote (") is opened but never closed.',
    );
    expect(messageOf(() => splitCommand(`curl $'abc`))).toBe(
      "A single quote (') is opened but never closed.",
    );
  });

  it(
    'refuses a command with too many parts, and splits a large one quickly',
    () => {
      expect(messageOf(() => splitCommand('a '.repeat(20_001)))).toBe(
        'This command has too many parts to convert.',
      );
      const big = `curl -d '${'x'.repeat(2_000_000)}' u`;
      expect(splitCommand(big).words[2]).toHaveLength(2_000_000);
      const growth = measureGrowth(
        (size) => `curl -d '${'x'.repeat(size)}' u`,
        (command) => splitCommand(command),
        { start: 10_000, max: 500_000 },
      );
      expect(growth.ok, growth.detail).toBe(true);
    },
    GROWTH_TIMEOUT,
  );
});

describe('parseCurl', () => {
  it('reads a Chrome "Copy as cURL (bash)" command', () => {
    const { request, notes } = parseCurl(
      `curl 'https://api.example.com/v1/items?page=2' \\
  -H 'accept: application/json' \\
  -H 'authorization: Bearer abc.def' \\
  -H 'content-type: application/json' \\
  --data-raw '{"name":"Ünïcode ✓","n":1}' \\
  --compressed`,
    );
    expect(request).toEqual({
      ...base,
      method: 'POST',
      url: 'https://api.example.com/v1/items?page=2',
      headers: [
        { name: 'accept', value: 'application/json' },
        { name: 'authorization', value: 'Bearer abc.def' },
        { name: 'content-type', value: 'application/json' },
      ],
      body: { kind: 'raw', text: '{"name":"Ünïcode ✓","n":1}' },
      compressed: true,
    });
    expect(notes).toEqual([]);
  });

  it('defaults like curl: GET, http://, and a form content type for -d', () => {
    expect(parseCurl('curl example.com').request).toEqual({ ...base, url: 'http://example.com' });
    const { request } = parseCurl('curl -d a=1 -d b=2 https://x.test');
    expect(request.method).toBe('POST');
    expect(request.body).toEqual({ kind: 'raw', text: 'a=1&b=2' });
    expect(request.headers).toEqual([
      { name: 'Content-Type', value: 'application/x-www-form-urlencoded' },
    ]);
  });

  it('handles bundled and attached short options', () => {
    const { request } = parseCurl('curl -sSLkXPUT -HX-A:1 -uuser:p:w https://x.test');
    expect(request.method).toBe('PUT');
    expect(request.followRedirects).toBe(true);
    expect(request.insecure).toBe(true);
    expect(request.headers).toEqual([{ name: 'X-A', value: '1' }]);
    expect(request.auth).toEqual({ user: 'user', password: 'p:w' });
  });

  it('accepts --option=value, --url, -- and a $ prompt', () => {
    const { request } = parseCurl('$ curl --request=DELETE --url https://x.test/1 -- ');
    expect(request.method).toBe('DELETE');
    expect(request.url).toBe('https://x.test/1');
    expect(parseCurl('curl -- -weird.test').request.url).toBe('http://-weird.test');
  });

  it('--data-urlencode encodes the way curl does', () => {
    const { request } = parseCurl(
      `curl --data-urlencode 'q=a b&c!' --data-urlencode '=é' --data-urlencode "(x)" https://x.test`,
    );
    expect(request.body).toEqual({ kind: 'raw', text: 'q=a%20b%26c%21&%C3%A9&%28x%29' });
  });

  it('--json concatenates and sets JSON headers', () => {
    const { request } = parseCurl(`curl --json '{"a":' --json '1}' https://x.test`);
    expect(request.body).toEqual({ kind: 'raw', text: '{"a":1}' });
    expect(request.headers).toEqual([
      { name: 'Content-Type', value: 'application/json' },
      { name: 'Accept', value: 'application/json' },
    ]);
  });

  it('-G moves the data into the query string', () => {
    const { request } = parseCurl('curl -G -d q=1 -d r=2 https://x.test/s?a=0');
    expect(request).toMatchObject({
      method: 'GET',
      url: 'https://x.test/s?a=0&q=1&r=2',
      body: null,
    });
    expect(parseCurl('curl -G -d q=1 https://x.test/s').request.url).toBe('https://x.test/s?q=1');
  });

  it('reads form fields and files', () => {
    const { request, notes } = parseCurl(
      `curl -F 'name=Zoë' -F 'photo=@"my;pic.png";type=image/png;filename=up.png' --form-string 'raw=@not-a-file' -F 'note=<note.txt' https://x.test`,
    );
    expect(request.method).toBe('POST');
    expect(request.body).toEqual({
      kind: 'multipart',
      parts: [
        { kind: 'text', name: 'name', value: 'Zoë' },
        { kind: 'file', name: 'photo', path: 'my;pic.png', type: 'image/png', filename: 'up.png' },
        { kind: 'text', name: 'raw', value: '@not-a-file' },
        { kind: 'file', name: 'note', path: 'note.txt' },
      ],
    });
    expect(notes).toEqual([{ kind: 'reads-file', option: '-F', path: 'note.txt' }]);
  });

  it('turns -A, -e, -b, -r and --oauth2-bearer into headers, unless -H set them', () => {
    const { request } = parseCurl(
      `curl -A 'Agent/1' -e https://r.test -b 'a=1' -b 'b=2' -r 0-99 --oauth2-bearer tok -H 'user-agent: Mine' https://x.test`,
    );
    expect(request.headers).toEqual([
      { name: 'user-agent', value: 'Mine' },
      { name: 'Referer', value: 'https://r.test' },
      { name: 'Cookie', value: 'a=1; b=2' },
      { name: 'Range', value: 'bytes=0-99' },
      { name: 'Authorization', value: 'Bearer tok' },
    ]);
  });

  it('treats "Name;" as an empty header and "Name:" as removing a default', () => {
    const { request } = parseCurl(`curl -H 'X-Empty;' -H 'Content-Type:' -d x https://x.test`);
    expect(request.headers).toEqual([{ name: 'X-Empty', value: '' }]);
  });

  it('chooses HEAD for -I and PUT for -T', () => {
    expect(parseCurl('curl -I https://x.test').request.method).toBe('HEAD');
    const upload = parseCurl('curl -T file.bin https://x.test');
    expect(upload.request.method).toBe('PUT');
    expect(upload.notes).toEqual([{ kind: 'reads-file', option: '-T', path: 'file.bin' }]);
  });

  it('reads timeouts and refuses a bad one', () => {
    expect(parseCurl('curl -m 2.5 https://x.test').request.timeoutSeconds).toBe(2.5);
    expect(messageOf(() => parseCurl('curl -m soon https://x.test'))).toBe(
      '"soon" is not a number of seconds.',
    );
    expect(messageOf(() => parseCurl('curl -m -1 https://x.test'))).toBe(
      '"-1" is not a number of seconds.',
    );
  });

  it('notes what it cannot carry over', () => {
    const { notes } = parseCurl(
      `curl -v -o out.json -x proxy:1 --digest -u bob --frobnicate -Wj -d @body.json -b jar.txt -H 'bad header' https://a.test https://b.test | jq`,
    );
    expect(notes).toEqual([
      { kind: 'more-commands' },
      { kind: 'ignored-option', option: '-x' },
      { kind: 'other-auth', option: '--digest' },
      { kind: 'no-password' },
      { kind: 'unknown-option', option: '--frobnicate' },
      { kind: 'unknown-option', option: '-W' },
      { kind: 'ignored-option', option: '-j' },
      { kind: 'reads-file', option: '--data', path: 'body.json' },
      { kind: 'reads-file', option: '-b', path: 'jar.txt' },
      { kind: 'bad-header', header: 'bad header' },
      { kind: 'extra-url', url: 'https://b.test' },
    ]);
  });

  it('handles --no- switches', () => {
    expect(parseCurl('curl -L --no-location https://x.test').request.followRedirects).toBe(false);
    expect(parseCurl('curl --no-progress-meter --no-buffer https://x.test').notes).toEqual([]);
  });

  it('accepts a path to curl and curl.exe', () => {
    expect(parseCurl('/usr/bin/curl https://x.test').request.url).toBe('https://x.test');
    expect(parseCurl('CURL.EXE https://x.test').request.url).toBe('https://x.test');
  });

  it('is not fooled by a key called __proto__', () => {
    const { request } = parseCurl(`curl -H '__proto__: x' -F '__proto__=y' https://x.test`);
    expect(request.headers).toEqual([{ name: '__proto__', value: 'x' }]);
    expect(emitPython(request).code).toContain("'__proto__': 'x'");
  });

  it('explains every refusal', () => {
    expect(messageOf(() => parseCurl('wget https://x.test'))).toBe(
      'This does not look like a curl command. It should start with the word curl.',
    );
    expect(messageOf(() => parseCurl('   '))).toBe(
      'This does not look like a curl command. It should start with the word curl.',
    );
    expect(messageOf(() => parseCurl('curl -s'))).toBe('The command has no URL.');
    expect(messageOf(() => parseCurl('curl ftp://x.test/f'))).toBe(
      'Only http and https addresses can be converted, and this one uses ftp.',
    );
    expect(messageOf(() => parseCurl('curl -d a -F b=c https://x.test'))).toBe(
      'The command mixes form fields (-F) with request data (-d), which curl itself refuses to send.',
    );
    expect(messageOf(() => parseCurl('curl https://x.test -H'))).toBe(
      'The option -H needs a value after it.',
    );
    expect(messageOf(() => parseCurl('curl --header'))).toBe(
      'The option --header needs a value after it.',
    );
    expect(messageOf(() => parseCurl('curl -X "PO ST" https://x.test'))).toBe(
      '"PO ST" is not a valid HTTP method name.',
    );
    expect(messageOf(() => parseCurl('curl ^"https://x.test^"'))).toBe(
      'This looks like a Windows Command Prompt command (it uses ^ escapes). Copy it as "cURL (bash)" instead.',
    );
  });
});

describe('quoting', () => {
  const nasty = `it's "q" \\ $HOME \`x\` \n\t\r\u0000\u001b\u2028 é 😀`;

  it('quotes for JavaScript and Python', () => {
    expect(quoteJs(nasty)).toBe(`'it\\'s "q" \\\\ $HOME \`x\` \\n\\t\\r\\x00\\x1b\\u2028 é 😀'`);
  });

  it('quotes for Go', () => {
    expect(quoteGo(nasty)).toBe(`"it's \\"q\\" \\\\ $HOME \`x\` \\n\\t\\r\\x00\\x1b\u2028 é 😀"`);
  });

  it('quotes for PHP, single when it can', () => {
    expect(quotePhp(`it's C:\\dir $x`)).toBe(`'it\\'s C:\\\\dir $x'`);
    expect(quotePhp('a\n$b"')).toBe(`"a\\n\\$b\\""`);
  });

  it('quotes for a POSIX shell and round-trips through the splitter', () => {
    expect(quoteShell('simple/path-1.2')).toBe('simple/path-1.2');
    expect(quoteShell('')).toBe("''");
    expect(quoteShell("it's")).toBe(`'it'\\''s'`);
    for (const value of [nasty, '', "'", "''", '-x', 'a b', '!history', '~home', '#hash']) {
      expect(splitCommand(`x ${quoteShell(value)}`).words).toEqual(['x', value]);
    }
  });

  it('url-encodes like curl', () => {
    expect(curlUrlEncode("a b!*'()~._-é😀")).toBe('a%20b%21%2A%27%28%29~._-%C3%A9%F0%9F%98%80');
    expect(curlUrlEncode('')).toBe('');
  });
});

describe('emitters', () => {
  const post: CurlRequest = {
    ...base,
    method: 'POST',
    headers: [
      { name: 'Content-Type', value: 'application/json' },
      { name: 'X-Tag', value: 'a' },
      { name: 'x-tag', value: 'b' },
    ],
    body: { kind: 'raw', text: '{"name":"Zoë"}' },
    auth: { user: 'ann', password: 'pä' },
    timeoutSeconds: 2.5,
  };

  it('writes fetch', () => {
    expect(emitFetch(post).code).toBe(
      [
        "const response = await fetch('https://api.example.com/items', {",
        "  method: 'POST',",
        '  headers: {',
        "    'Content-Type': 'application/json',",
        "    'X-Tag': 'a, b',",
        "    'Authorization': 'Basic YW5uOnDDpA==',",
        '  },',
        `  body: '{"name":"Zoë"}',`,
        '  signal: AbortSignal.timeout(2500),',
        '});',
        'console.log(response.status);',
        'console.log(await response.text());',
      ].join('\n'),
    );
    expect(emitFetch(base).code.split('\n')[0]).toBe(
      "const response = await fetch('https://api.example.com/items');",
    );
    expect(emitFetch({ ...base, insecure: true }).unsupported).toEqual(['insecure']);
  });

  it('writes Axios', () => {
    expect(emitAxios({ ...post, insecure: true }).code).toBe(
      [
        "import axios from 'axios';",
        "import https from 'node:https';",
        '',
        'const response = await axios({',
        "  method: 'post',",
        "  url: 'https://api.example.com/items',",
        '  headers: {',
        "    'Content-Type': 'application/json',",
        "    'X-Tag': 'a, b',",
        '  },',
        `  data: '{"name":"Zoë"}',`,
        "  auth: { username: 'ann', password: 'pä' },",
        '  timeout: 2500,',
        '  httpsAgent: new https.Agent({ rejectUnauthorized: false }),',
        '});',
        'console.log(response.status);',
        'console.log(response.data);',
      ].join('\n'),
    );
  });

  it('writes Python requests', () => {
    expect(emitPython(post).code).toBe(
      [
        'import requests',
        '',
        'response = requests.post(',
        "    'https://api.example.com/items',",
        '    headers={',
        "        'Content-Type': 'application/json',",
        "        'X-Tag': 'a, b',",
        '    },',
        `    data='{"name":"Zoë"}'.encode('utf-8'),`,
        "    auth=('ann', 'pä'),",
        '    timeout=2.5,',
        '    allow_redirects=False,',
        ')',
        'print(response.status_code)',
        'print(response.text)',
      ].join('\n'),
    );
    const custom = emitPython({
      ...base,
      method: 'PROPFIND',
      followRedirects: true,
      insecure: true,
    });
    expect(custom.code).toContain("response = requests.request('PROPFIND', ");
    expect(custom.code).toContain('    verify=False,');
    expect(custom.code).not.toContain('allow_redirects');
  });

  it('writes Go', () => {
    const go = emitGo({
      ...post,
      insecure: true,
      headers: [...post.headers, { name: 'Host', value: 'h.test' }],
    }).code;
    expect(go).toContain(
      'import (\n\t"crypto/tls"\n\t"fmt"\n\t"io"\n\t"net/http"\n\t"strings"\n\t"time"\n)',
    );
    expect(go).toContain('\tpayload := strings.NewReader("{\\"name\\":\\"Zoë\\"}")');
    expect(go).toContain(
      '\treq, err := http.NewRequest("POST", "https://api.example.com/items", payload)',
    );
    expect(go).toContain('\treq.Header.Add("X-Tag", "a")\n\treq.Header.Add("x-tag", "b")');
    expect(go).toContain('\treq.Host = "h.test"');
    expect(go).toContain('\treq.SetBasicAuth("ann", "pä")');
    expect(go).toContain('\t\tTimeout: 2500 * time.Millisecond,');
    expect(go).toContain('InsecureSkipVerify: true');
    expect(go).toContain('return http.ErrUseLastResponse');
    const plain = emitGo({ ...base, followRedirects: true, timeoutSeconds: 30 }).code;
    expect(plain).toContain('\t\tTimeout: 30 * time.Second,');
    expect(plain).toContain('http.NewRequest("GET", "https://api.example.com/items", nil)');
    expect(emitGo({ ...base, followRedirects: true }).code).toContain(
      '\tclient := &http.Client{}\n',
    );
  });

  it('writes PHP', () => {
    expect(emitPhp({ ...post, followRedirects: true, compressed: true }).code).toBe(
      [
        '<?php',
        '',
        "$ch = curl_init('https://api.example.com/items');",
        'curl_setopt_array($ch, [',
        '    CURLOPT_RETURNTRANSFER => true,',
        '    CURLOPT_HTTPHEADER => [',
        "        'Content-Type: application/json',",
        "        'X-Tag: a',",
        "        'x-tag: b',",
        '    ],',
        `    CURLOPT_POSTFIELDS => '{"name":"Zoë"}',`,
        "    CURLOPT_USERPWD => 'ann:pä',",
        '    CURLOPT_FOLLOWLOCATION => true,',
        "    CURLOPT_ENCODING => '',",
        '    CURLOPT_TIMEOUT_MS => 2500,',
        ']);',
        '$response = curl_exec($ch);',
        'if ($response === false) {',
        '    echo curl_error($ch), PHP_EOL;',
        '} else {',
        '    echo curl_getinfo($ch, CURLINFO_RESPONSE_CODE), PHP_EOL;',
        '    echo $response, PHP_EOL;',
        '}',
        'curl_close($ch);',
      ].join('\n'),
    );
    expect(emitPhp({ ...base, method: 'HEAD' }).code).toContain('CURLOPT_NOBODY => true');
    expect(emitPhp({ ...base, method: 'POST' }).code).toContain('CURLOPT_POST => true');
    expect(emitPhp({ ...base, method: 'DELETE' }).code).toContain(
      "CURLOPT_CUSTOMREQUEST => 'DELETE'",
    );
    expect(emitPhp({ ...base, headers: [{ name: 'X-E', value: '' }] }).code).toContain("'X-E;'");
  });

  it('a hand-written Authorization header replaces -u everywhere', () => {
    const request: CurlRequest = {
      ...base,
      headers: [{ name: 'Authorization', value: 'Token t' }],
      auth: { user: 'u', password: 'p' },
    };
    expect(emitFetch(request).code).not.toContain('Basic');
    expect(emitPython(request).code).not.toContain('auth=');
    expect(emitGo(request).code).not.toContain('SetBasicAuth');
  });

  it('writes multipart bodies and drops a stale boundary', () => {
    const request = parseCurl(
      `curl -H 'Content-Type: multipart/form-data; boundary=old' -F 'a=1' -F 'f=@dir/pic.png;type=image/png' https://x.test`,
    ).request;
    const fetchCode = emitFetch(request).code;
    expect(fetchCode).toContain("import { openAsBlob } from 'node:fs';");
    expect(fetchCode).toContain("form.append('a', '1');");
    expect(fetchCode).toContain(
      "form.append('f', await openAsBlob('dir/pic.png', { type: 'image/png' }), 'pic.png');",
    );
    expect(fetchCode).toContain('  body: form,');
    expect(fetchCode).not.toContain('boundary');
    expect(emitPython(request).code).toContain(
      "        ('f', ('pic.png', open('dir/pic.png', 'rb'), 'image/png')),",
    );
    expect(emitPython(request).code).toContain("        ('a', (None, '1')),");
    const go = emitGo(request);
    expect(go.code).toContain('writer.CreateFormFile("f", "pic.png")');
    expect(go.code).toContain('req.Header.Set("Content-Type", writer.FormDataContentType())');
    expect(go.code).not.toContain('boundary=old');
    expect(go.unsupported).toEqual(['part-type']);
    expect(emitPhp(request).code).toContain(
      "        'f' => new CURLFile('dir/pic.png', 'image/png', 'pic.png'),",
    );
    expect(emitAxios(request).code).toContain('  data: form,');
  });

  it('emitCode picks the target', () => {
    expect(emitCode(base, 'python').code).toBe(emitPython(base).code);
    expect(emitCode(base, 'go').code).toBe(emitGo(base).code);
  });
});

describe('emitCurl', () => {
  it('writes a readable multi-line command', () => {
    expect(
      emitCurl({
        ...base,
        method: 'PATCH',
        headers: [{ name: 'Accept', value: 'application/json' }],
        body: { kind: 'raw', text: `{"note":"it's"}` },
        followRedirects: true,
      }),
    ).toBe(
      [
        'curl -X PATCH https://api.example.com/items \\',
        "  -H 'Accept: application/json' \\",
        `  --data-raw '{"note":"it'\\''s"}' \\`,
        '  -L',
      ].join('\n'),
    );
  });

  it('writes one line, --head, form fields and implied methods', () => {
    expect(emitCurl({ ...base, method: 'HEAD' }, { multiline: false })).toBe(
      'curl --head https://api.example.com/items',
    );
    expect(
      emitCurl(
        {
          ...base,
          method: 'POST',
          headers: [{ name: 'Content-Type', value: 'application/x-www-form-urlencoded' }],
          body: {
            kind: 'form',
            fields: [
              ['q', 'a b'],
              ['na&me', 'é'],
            ],
          },
        },
        { multiline: false },
      ),
    ).toBe(
      "curl https://api.example.com/items --data-urlencode 'q=a b' --data-urlencode 'na%26me=é'",
    );
  });

  const samples: CurlRequest[] = [
    base,
    { ...base, method: 'HEAD' },
    {
      ...base,
      method: 'GET',
      body: { kind: 'raw', text: 'x' },
      headers: [{ name: 'Content-Type', value: 'text/plain' }],
    },
    {
      ...base,
      method: 'DELETE',
      auth: { user: "o'neil", password: 'p@ss:wörd' },
      insecure: true,
      compressed: true,
      timeoutSeconds: 10,
    },
    {
      ...base,
      method: 'POST',
      headers: [
        { name: 'X-Empty', value: '' },
        { name: 'Content-Type', value: 'application/x-www-form-urlencoded' },
      ],
      body: { kind: 'raw', text: "a='1'&b=$x\n😀" },
    },
    {
      ...base,
      method: 'POST',
      body: {
        kind: 'multipart',
        parts: [
          { kind: 'text', name: 'n', value: '@literal;type=x' },
          {
            kind: 'file',
            name: 'f',
            path: 'a;b "c".txt',
            type: 'text/plain',
            filename: 'up,1.txt',
          },
        ],
      },
    },
  ];

  it.each(samples.map((request, index) => [index, request] as const))(
    'round-trips request %i through parseCurl',
    (_index, request) => {
      for (const multiline of [true, false]) {
        const parsed = parseCurl(emitCurl(request, { multiline }));
        expect(parsed.notes).toEqual([]);
        expect(parsed.request).toEqual(request);
      }
    },
  );

  it('round-trips a form body to the bytes it stands for', () => {
    const request: CurlRequest = {
      ...base,
      method: 'POST',
      headers: [{ name: 'Content-Type', value: 'application/x-www-form-urlencoded' }],
      body: {
        kind: 'form',
        fields: [
          ['q', "a b!'"],
          ['ä', '😀'],
        ],
      },
    };
    expect(parseCurl(emitCurl(request)).request.body).toEqual({
      kind: 'raw',
      text: 'q=a%20b%21%27&%C3%A4=%F0%9F%98%80',
    });
  });
});

describe('review probes', () => {
  it('turns off URL globbing when the address holds [ ] { }, which curl would expand', () => {
    const command = emitCurl(
      { ...base, url: 'https://api.example.com/?a[]=1&b={x}' },
      { multiline: false },
    );
    expect(command).toBe("curl 'https://api.example.com/?a[]=1&b={x}' -g");
    expect(emitCurl(base, { multiline: false })).not.toContain('-g');
  });

  it('folds repeated header names in first-seen order, cookies with a semicolon', () => {
    const request: CurlRequest = {
      ...base,
      headers: [
        { name: 'Cookie', value: 'a=1' },
        { name: 'X-Tag', value: '1' },
        { name: 'cookie', value: 'b=2' },
        { name: 'x-tag', value: '2' },
        { name: 'X-TAG', value: '3' },
      ],
    };
    expect(emitFetch(request).code).toContain(
      ["    'Cookie': 'a=1; b=2',", "    'X-Tag': '1, 2, 3',"].join('\n'),
    );
    expect(request.headers[0]).toEqual({ name: 'Cookie', value: 'a=1' });
  });

  it(
    'reads and writes thousands of distinct headers in time that grows with their number',
    () => {
      const command = (count: number) =>
        `curl https://x.test ${Array.from({ length: count }, (_, i) => `-H h${i}:v`).join(' ')}`;
      const { request } = parseCurl(command(9_990));
      expect(request.headers).toHaveLength(9_990);
      expect(emitFetch(request).code).toContain("'h9989': 'v',");
      expect(emitPython(request).code).toContain("'h9989': 'v',");
      const parsing = measureGrowth(command, parseCurl, { start: 100, max: 2_000 });
      expect(parsing.ok, `parse: ${parsing.detail}`).toBe(true);
      for (const target of TARGETS) {
        const growth = measureGrowth(
          (count) => parseCurl(command(count)).request,
          (parsed) => emitCode(parsed, target),
          { start: 100, max: 2_000 },
        );
        expect(growth.ok, `${target}: ${growth.detail}`).toBe(true);
      }
    },
    GROWTH_TIMEOUT,
  );

  it('reads hostile and Unicode input without losing bytes', () => {
    const { request } = parseCurl(
      "curl -XPATCH 'https://x.test/é' -H $'X-A: \\xc3\\xa9' --data-binary $'line1\\nline2' -u 'a:b:c'",
    );
    expect(request.method).toBe('PATCH');
    expect(request.headers).toContainEqual({ name: 'X-A', value: 'é' });
    expect(request.body).toEqual({ kind: 'raw', text: 'line1\nline2' });
    expect(request.auth).toEqual({ user: 'a', password: 'b:c' });
    expect(emitPython(request).code).toContain("data='line1\\nline2',");
  });

  it('round-trips quoting of hostile values through the shell splitter', () => {
    const value = `it's $HOME \`x\` \\ "q" \n ☕ 😀`;
    expect(splitCommand(`curl ${quoteShell(value)}`).words).toEqual(['curl', value]);
  });
});
