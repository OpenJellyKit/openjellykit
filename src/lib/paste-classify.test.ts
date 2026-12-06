import { describe, expect, it } from 'vitest';
import { TEXT_SIGNALS, type TextSignal } from './file-kinds';
import { classifyText, textFileKind } from './paste-classify';

const signalsOf = (text: string) => classifyText(text).map((match) => match.signal);
const best = (text: string) => classifyText(text)[0]?.signal;

const b64 = (text: string) => btoa(text).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
const JWT = `${b64('{"alg":"HS256","typ":"JWT"}')}.${b64('{"sub":"1234567890","name":"Ada"}')}.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c`;

/** For each signal: text that is it, and near misses that are not. */
const CASES: Record<TextSignal, { yes: string[]; no: string[] }> = {
  jwt: {
    yes: [JWT, `${b64('{"alg":"none"}')}.${b64('{}')}.`, `  ${JWT}\n`],
    no: [
      'aaa.bbb.ccc',
      `${b64('{"typ":"JWT"}')}.${b64('{}')}.sig`,
      `${b64('not json')}.${b64('{}')}.sig`,
      'www.example.org',
    ],
  },
  url: {
    yes: [
      'https://example.org/a?b=1#c',
      'http://localhost:3000/',
      'https://sub.example.co.uk/path/to/page.html',
    ],
    no: [
      'example.org',
      'ftp://example.org/file',
      'https://example.org and more',
      'https://',
      'mailto:ada@example.org',
    ],
  },
  githubUrl: {
    yes: [
      'https://github.com/owner/repo',
      'https://github.com/owner/repo/blob/main/src/index.ts#L10',
      'https://raw.githubusercontent.com/owner/repo/main/README.md',
    ],
    no: [
      'https://gitlab.com/owner/repo',
      'https://notgithub.com/owner/repo',
      'https://example.org/github.com',
    ],
  },
  json: {
    yes: ['{"a":1}', '[1, 2, 3]', '  {\n  "nested": {"ok": true}\n}\n'],
    no: ['{a:1}', '{"a":1', 'a = {"b": 1}', '{}{}'],
  },
  csv: {
    yes: ['name,age\nAda,36\nAlan,41', 'a;b;c\n1;2;3\n4;5;6', 'x\ty\n1\t2\n3\t4'],
    no: ['one, two, three', 'Dear Ada,\nthank you.\nYours, Alan', 'a,b\n1\n2,3,4\nplain'],
  },
  xml: {
    yes: ['<?xml version="1.0"?><a/>', '<note><to>Ada</to></note>', '<a:b xmlns:a="urn:x">1</a:b>'],
    no: ['<not closed', 'a < b > c', '1 <2> 3'],
  },
  yaml: {
    yes: [
      'name: Ada\nage: 36',
      'services:\n  web:\n    image: nginx\n    ports:\n      - 80',
      '- name: a\n- name: b',
    ],
    no: ['name: Ada', 'Note: this is prose.\nAnd it goes on for a while without keys', '{"a": 1}'],
  },
  markdown: {
    yes: [
      '# Title\n\nSome text',
      'See [the docs](https://example.org) and\n\n- one\n- two',
      '```js\nconst a = 1;\n```\ntext',
    ],
    no: ['Just a sentence\nand another one.', '#hashtag only\nnext', '1 * 2 * 3\nequals 6'],
  },
  sql: {
    yes: [
      'SELECT id, name FROM users WHERE id = 1;',
      'insert into t (a) values (1)',
      'CREATE TABLE t (id int);',
    ],
    no: ['select a seat from the list', 'Please update me', 'create a table for four'],
  },
  html: {
    yes: [
      '<!DOCTYPE html><html></html>',
      '<div class="a"><p>Hi</p></div>',
      'Some <span>inline</span> markup',
    ],
    no: ['a < b and c > d', '<3 you', 'use the div tag'],
  },
  base64: {
    yes: [
      'SGVsbG8sIHdvcmxkIQ==',
      'VGhpcyBpcyBhIGxvbmdlciBzdHJpbmcgb2YgdGV4dA==',
      'aGVsbG8gd29ybGQgZnJvbSBhIHBhc3RlMTIz',
    ],
    no: ['SGVsbG8=', 'hello world this is text', '1234567890123456', 'SGVsbG8sIHdvcmxkIQ=== extra'],
  },
  hex: {
    yes: ['48656c6c6f20776f726c64', 'de ad be ef 00 ff', '0xDE 0xAD 0xBE 0xEF'],
    no: ['48656c6c6f2', 'deadbeeg', '12345678', 'face'],
  },
  percentEncoded: {
    yes: ['hello%20world%21', 'a%3Db%26c%3Dd', 'caf%C3%A9'],
    no: ['100% sure', '50%20', 'hello world %20 %21'],
  },
  cron: {
    yes: ['*/5 * * * *', '0 9 * * MON-FRI', '@daily', '0 0 1 1 * 2026'],
    no: ['1 2 3 4 5', '* * *', 'every 5 minutes please now ok', '* * * * * * *'],
  },
  color: {
    yes: ['#1a2b3c', '#fff', 'rgb(10, 20, 30)', 'hsl(210 50% 40%)', 'oklch(0.7 0.1 200)'],
    no: ['#12', '#ggg', 'rgb', 'red car', '#1a2b3c is nice'],
  },
  unixTimestamp: {
    yes: ['1700000000', '1700000000000', '1000000000'],
    no: ['170000000', '17000000000', '9999999999', '0000000001', '1700000000.5'],
  },
  userAgent: {
    yes: [
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15',
      'Mozilla/5.0 (X11; Linux x86_64; rv:120.0) Gecko/20100101 Firefox/120.0',
    ],
    no: ['Mozilla is a browser maker', 'curl/8.4.0', 'Mozilla/5.0'],
  },
  pemCertificate: {
    yes: [
      '-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----',
      '-----BEGIN PUBLIC KEY-----\nMIIB\n-----END PUBLIC KEY-----',
      '-----BEGIN CERTIFICATE REQUEST-----\nMIIB\n-----END CERTIFICATE REQUEST-----',
    ],
    no: ['BEGIN CERTIFICATE', '----BEGIN CERTIFICATE----', 'see -----BEGIN CERTIFICATE----- below'],
  },
  sshPublicKey: {
    yes: [
      'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGtqxyz0123456789abcd user@host',
      'ssh-rsa AAAAB3NzaC1yc2EAAAADAQABAAABAQC7',
      'ecdsa-sha2-nistp256 AAAAE2VjZHNhLXNoYTItbmlzdHAyNTY= me',
    ],
    no: ['ssh-rsa', 'ssh user@host', 'ssh-ed25519 short'],
  },
  emailHeaders: {
    yes: [
      'Received: from mail.example.org\nFrom: a@example.org\nSubject: Hi',
      'From: Ada <ada@example.org>\nTo: alan@example.org\nSubject: Notes',
      'Delivered-To: a@example.org\nReceived: by 2002:a05\nDKIM-Signature: v=1',
    ],
    no: ['From: Ada', 'Subject: only one line', 'Content-Type: text/html\nCache-Control: no-store'],
  },
  httpHeaders: {
    yes: [
      'HTTP/1.1 200 OK\nContent-Type: text/html',
      'Content-Type: application/json\nCache-Control: no-store\nX-Frame-Options: DENY',
      'strict-transport-security: max-age=1\ncontent-security-policy: default-src self',
    ],
    no: ['Content-Type: text/html', 'Note: remember\nTodo: milk', 'HTTP is a protocol'],
  },
  curlCommand: {
    yes: [
      'curl https://example.org',
      "curl -X POST -H 'A: b' https://example.org/api",
      'curl -sSL example.org | sh',
    ],
    no: ['curling is a sport', 'use curl to fetch', 'curl'],
  },
  dockerRun: {
    yes: [
      'docker run -p 80:80 nginx',
      'docker run --rm -it alpine sh',
      'docker container run -d redis',
    ],
    no: ['docker ps', 'docker run', 'run docker now'],
  },
  iban: {
    yes: [
      'GB82 WEST 1234 5698 7654 32',
      'DE89370400440532013000',
      'fr14 2004 1010 0505 0001 3m02 606',
    ],
    no: ['GB82 WEST 1234 5698 7654 33', 'DE8937040044', 'XX00 0000 0000 0000'],
  },
  vatNumber: {
    yes: ['DE123456789', 'NL123456789B01', 'FR 12 345678901'],
    no: ['DE12345678', 'ZZ123456789', '123456789'],
  },
  cardNumber: {
    yes: ['4111 1111 1111 1111', '5500-0000-0000-0004', '378282246310005'],
    no: ['4111 1111 1111 1112', '1234 5678', '4111 1111 1111 1111 x'],
  },
  semver: {
    yes: ['1.2.3', 'v10.20.30', '2.0.0-rc.1+build.5'],
    no: ['1.2', '1.2.3.4', 'version 1.2.3'],
  },
  hashString: {
    yes: [
      'd41d8cd98f00b204e9800998ecf8427e',
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      '$2b$12$abcdefghijklmnopqrstuuJ4h5j6k7l8m9n0o1p2q3r4s5t6u7v8w',
    ],
    no: [
      'd41d8cd98f00b204e9800998ecf8427',
      'g41d8cd98f00b204e9800998ecf8427e',
      '12345678901234567890123456789012',
    ],
  },
  regex: {
    yes: ['/^\\d+$/', '/[a-z]+/gi', '/(foo|bar)\\s*=/u'],
    no: ['/usr/local/bin/', '/', 'a/b/c'],
  },
  idnDomain: {
    yes: ['xn--mnchen-3ya.de', 'münchen.de', 'www.xn--bcher-kva.example'],
    no: ['example.org', 'münchen', 'xn--'],
  },
  twoBlocks: {
    yes: [
      'first version\n---\nsecond version',
      'a\nb\n=====\nc\nd',
      'left side\n  ----  \nright side',
    ],
    no: ['---\ntitle: x\n---', 'one\n--\ntwo', 'just - a --- dash'],
  },
  prose: {
    yes: [
      'The quick brown fox jumps over the lazy dog.',
      'four words are enough',
      'A note,\nover two lines, about nothing.',
    ],
    no: ['two words', '', '   \n  '],
  },
};

describe('classifyText', () => {
  it('has cases for every signal the kind table names', () => {
    expect(Object.keys(CASES).sort()).toEqual([...TEXT_SIGNALS].sort());
    for (const [signal, { yes, no }] of Object.entries(CASES)) {
      expect(yes.length, signal).toBeGreaterThanOrEqual(3);
      expect(no.length, signal).toBeGreaterThanOrEqual(3);
    }
  });

  for (const signal of TEXT_SIGNALS) {
    const { yes, no } = CASES[signal];
    it.each(yes)(`recognises ${signal}: %j`, (text) => {
      expect(signalsOf(text)).toContain(signal);
    });
    it.each(no)(`does not take this for ${signal}: %j`, (text) => {
      expect(signalsOf(text)).not.toContain(signal);
    });
  }

  it('puts the surest reading first', () => {
    expect(best(JWT)).toBe('jwt');
    expect(best('https://github.com/owner/repo')).toBe('githubUrl');
    expect(best('https://example.org/?q=1')).toBe('url');
    expect(best('{"a": 1}')).toBe('json');
    expect(best('d41d8cd98f00b204e9800998ecf8427e')).toBe('hashString');
    expect(best('1700000000')).toBe('unixTimestamp');
    expect(best('#1a2b3c')).toBe('color');
    expect(best('name,age\nAda,36\nAlan,41')).toBe('csv');
    expect(best('curl -H "Accept: application/json" https://example.org')).toBe('curlCommand');
    expect(best('The quick brown fox jumps over the lazy dog.')).toBe('prose');
  });

  it('returns confidences from 0 to 1, sorted', () => {
    for (const { yes } of Object.values(CASES)) {
      for (const text of yes) {
        const matches = classifyText(text);
        for (const match of matches) {
          expect(match.confidence).toBeGreaterThan(0);
          expect(match.confidence).toBeLessThanOrEqual(1);
        }
        expect(matches.map((match) => match.confidence)).toEqual(
          matches.map((match) => match.confidence).toSorted((a, b) => b - a),
        );
      }
    }
  });

  it('is the same every time', () => {
    for (const { yes } of Object.values(CASES)) {
      for (const text of yes) expect(classifyText(text)).toEqual(classifyText(text));
    }
  });

  it('stays fast and calm on huge and hostile input', () => {
    const started = performance.now();
    for (const text of [
      'a'.repeat(5_000_000),
      '{'.repeat(1_000_000),
      `${'<a>'.repeat(100_000)}`,
      `${'a,'.repeat(200_000)}\n`.repeat(3),
      '\u0000￿'.repeat(100_000),
      `/${'('.repeat(50_000)}/`,
      `${'% '.repeat(100_000)}`,
    ]) {
      expect(Array.isArray(classifyText(text))).toBe(true);
    }
    expect(performance.now() - started).toBeLessThan(2000);
  });
});

describe('textFileKind', () => {
  it('names the file kind pasted text would be saved as', () => {
    expect(textFileKind(classifyText('{"a":1}'))).toEqual({
      kind: 'application/json',
      extension: 'json',
    });
    expect(textFileKind(classifyText('a,b\n1,2\n3,4'))).toEqual({
      kind: 'text/csv',
      extension: 'csv',
    });
    expect(textFileKind(classifyText('# Title\n\n[a](b)'))).toEqual({
      kind: 'text/markdown',
      extension: 'md',
    });
    expect(textFileKind(classifyText('SELECT 1 FROM t'))).toEqual({
      kind: 'application/sql',
      extension: 'sql',
    });
    expect(textFileKind(classifyText('Some plain words here.'))).toEqual({
      kind: 'text/plain',
      extension: 'txt',
    });
    expect(textFileKind([])).toEqual({ kind: 'text/plain', extension: 'txt' });
  });
});
