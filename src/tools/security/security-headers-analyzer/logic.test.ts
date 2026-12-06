import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  analyzeHeaders,
  checkCookie,
  gradeOf,
  inspect,
  parseCsp,
  parseHeaders,
  type Finding,
} from './logic';
import { s } from './strings';

const STRONG = [
  'HTTP/2 200',
  'strict-transport-security: max-age=63072000; includeSubDomains; preload',
  "content-security-policy: default-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'",
  'x-content-type-options: nosniff',
  'referrer-policy: strict-origin-when-cross-origin',
  'permissions-policy: camera=(), microphone=()',
  'cross-origin-opener-policy: same-origin',
  'set-cookie: __Host-id=abc; Path=/; Secure; HttpOnly; SameSite=Strict',
].join('\n');

function analyze(text: string): Finding[] {
  return analyzeHeaders(parseHeaders(text).headers);
}

function about(findings: Finding[], header: string): Finding[] {
  return findings.filter((f) => f.header === header);
}

describe('parseHeaders', () => {
  it('reads names case-insensitively and keeps repeated headers in order', () => {
    const { headers } = parseHeaders('Set-Cookie: a=1\nset-cookie: b=2\nX-Test:  spaced  ');
    expect(headers.get('set-cookie')).toEqual(['a=1', 'b=2']);
    expect(headers.get('x-test')).toEqual(['spaced']);
  });

  it('keeps only the last response of a redirect chain', () => {
    const parsed = parseHeaders('HTTP/1.1 301 Moved\nlocation: /x\n\nHTTP/1.1 200 OK\nserver: a');
    expect(parsed.responses).toBe(2);
    expect([...parsed.headers.keys()]).toEqual(['server']);
  });

  it('handles CRLF, folded lines and curl -v output', () => {
    const text =
      '> GET / HTTP/1.1\r\n> Host: example.com\r\n< HTTP/1.1 200 OK\r\n< x-long: one\r\n  two\r\n* done';
    const parsed = parseHeaders(text);
    expect(parsed.headers.get('x-long')).toEqual(['one two']);
    expect(parsed.headers.has('host')).toBe(false);
    expect(parsed.ignored).toBe(3);
  });

  it('reads a paste that is indented as a whole as separate headers, not folded lines', () => {
    const text =
      '    HTTP/1.1 200 OK\n    content-type: text/html\n    strict-transport-security: max-age=63072000\n      continued';
    const { headers } = parseHeaders(text);
    expect(headers.get('content-type')).toEqual(['text/html']);
    expect(headers.get('strict-transport-security')).toEqual(['max-age=63072000 continued']);
  });

  it('skips lines that are not headers, including Unicode names', () => {
    const parsed = parseHeaders('hello world\nnaïve: x\n: nothing\nok: 1');
    expect([...parsed.headers.keys()]).toEqual(['ok']);
    expect(parsed.ignored).toBe(3);
  });

  it('cannot be confused by a header named __proto__', () => {
    const parsed = parseHeaders('__proto__: x\nconstructor: y');
    expect(parsed.headers.get('__proto__')).toEqual(['x']);
    expect(Object.prototype).not.toHaveProperty('x');
  });

  it('copes with a very large paste quickly', () => {
    const text = 'x-filler: a\n'.repeat(20_000) + 'x-content-type-options: nosniff';
    const started = Date.now();
    const { headers } = parseHeaders(text);
    expect(headers.get('x-filler')).toHaveLength(20_000);
    expect(Date.now() - started).toBeLessThan(2000);
  });
});

describe('parseCsp', () => {
  it('splits directives and ignores a repeated one', () => {
    const csp = parseCsp("script-src 'self'; SCRIPT-SRC *; img-src * data:;;");
    expect(csp.get('script-src')).toEqual(["'self'"]);
    expect(csp.get('img-src')).toEqual(['*', 'data:']);
  });
});

describe('analyzeHeaders', () => {
  it('finds nothing wrong with a strong set', () => {
    const findings = analyze(STRONG);
    expect(findings.filter((f) => f.status === 'bad' || f.status === 'warn')).toEqual([]);
    expect(gradeOf(findings)).toBe('A');
  });

  it('reports every missing core header', () => {
    const findings = analyze('content-type: text/html');
    expect(about(findings, 'Strict-Transport-Security')[0]?.message).toBe(s.hstsMissing);
    expect(about(findings, 'Content-Security-Policy')[0]?.message).toBe(s.cspMissing);
    expect(about(findings, 'X-Frame-Options')[0]?.message).toBe(s.frameMissing);
    expect(about(findings, 'X-Content-Type-Options')[0]?.message).toBe(s.nosniffMissing);
    expect(about(findings, 'Referrer-Policy')[0]?.status).toBe('info');
    expect(gradeOf(findings)).toBe('D');
  });

  it('grades HSTS by max-age and subdomains', () => {
    const hsts = (value: string) =>
      about(analyze(`strict-transport-security: ${value}`), 'Strict-Transport-Security')[0];
    expect(hsts('max-age=86400')?.message).toBe(s.hstsShort('1'));
    expect(hsts('max-age=0')?.message).toBe(s.hstsZero);
    expect(hsts('includeSubDomains')?.message).toBe(s.hstsNoMaxAge);
    expect(hsts('max-age=31536000')?.message).toBe(s.hstsNoSub);
    expect(hsts('MAX-AGE="31536000"; includesubdomains')?.status).toBe('good');
  });

  it('finds the classic CSP weaknesses', () => {
    const findings = about(
      analyze("content-security-policy: script-src 'self' 'unsafe-inline' 'unsafe-eval' https:"),
      'Content-Security-Policy',
    ).map((f) => f.message);
    expect(findings).toEqual([
      s.cspUnsafeInline,
      s.cspUnsafeEval,
      s.cspWildcard('https:'),
      s.cspNoObject,
      s.cspNoBase,
    ]);
  });

  it('accepts unsafe-inline when a nonce or strict-dynamic makes browsers ignore it', () => {
    const messages = about(
      analyze(
        "content-security-policy: script-src 'nonce-r4nd0m' 'strict-dynamic' 'unsafe-inline' https:; object-src 'none'; base-uri 'none'",
      ),
      'Content-Security-Policy',
    ).map((f) => f.message);
    expect(messages).toEqual([s.cspGood]);
  });

  it('counts a weakness only when no second policy closes it', () => {
    const text =
      "content-security-policy: script-src * 'unsafe-inline'\ncontent-security-policy: script-src 'self'; object-src 'none'; base-uri 'self'";
    expect(about(analyze(text), 'Content-Security-Policy').map((f) => f.message)).toEqual([
      s.cspGood,
    ]);
  });

  it('notices a report-only policy and a policy with no script rule', () => {
    const reportOnly = analyze("content-security-policy-report-only: default-src 'self'");
    expect(about(reportOnly, 'Content-Security-Policy')[0]?.message).toBe(s.cspReportOnly);
    const imgOnly = analyze('content-security-policy: img-src *');
    expect(about(imgOnly, 'Content-Security-Policy')[0]?.message).toBe(s.cspNoScript);
  });

  it('checks framing through X-Frame-Options or frame-ancestors', () => {
    expect(about(analyze('x-frame-options: deny'), 'X-Frame-Options')[0]?.status).toBe('good');
    expect(
      about(analyze('x-frame-options: ALLOW-FROM https://a.example'), 'X-Frame-Options')[0]
        ?.message,
    ).toBe(s.frameAllowFrom);
    expect(about(analyze('x-frame-options: maybe'), 'X-Frame-Options')[0]?.message).toBe(
      s.frameInvalid('maybe'),
    );
    expect(
      about(analyze("content-security-policy: frame-ancestors 'none'"), 'CSP frame-ancestors')[0]
        ?.status,
    ).toBe('good');
  });

  it('does not call frame-ancestors that allows any site good', () => {
    for (const source of ['*', 'https:', 'http:']) {
      const finding = about(
        analyze(`content-security-policy: frame-ancestors ${source}; default-src 'self'`),
        'CSP frame-ancestors',
      )[0];
      expect(finding?.status).toBe('bad');
      expect(finding?.message).toBe(s.frameAnyByCsp(source));
    }
    expect(
      about(
        analyze("content-security-policy: frame-ancestors 'self' https://a.example"),
        'CSP frame-ancestors',
      )[0]?.status,
    ).toBe('good');
  });

  it('uses the last referrer policy a browser recognises', () => {
    const policy = (value: string) =>
      about(analyze(`referrer-policy: ${value}`), 'Referrer-Policy')[0]?.message;
    expect(policy('unsafe-url')).toBe(s.referrerUnsafe);
    expect(policy('no-referrer, no-referrer-when-downgrade')).toBe(s.referrerDowngrade);
    expect(policy('unsafe-url, made-up, same-origin')).toBe(s.referrerGood('same-origin'));
    expect(policy('whatever')).toBe(s.referrerUnknown('whatever'));
  });

  it('flags version disclosure, deprecated and obsolete headers', () => {
    const findings = analyze(
      'server: Apache/2.4.1 (Unix)\nx-powered-by: PHP/8.1\nx-aspnet-version: 4.0\nx-xss-protection: 1; mode=block\nexpect-ct: max-age=0\nfeature-policy: camera none',
    );
    expect(about(findings, 'Server')[0]?.message).toBe(s.serverVersion('Apache/2.4.1 (Unix)'));
    expect(about(findings, 'X-Powered-By')[0]?.message).toBe(s.poweredBy('PHP/8.1'));
    expect(about(findings, 'X-AspNet-Version')[0]?.message).toBe(s.versionHeader('4.0'));
    expect(about(findings, 'X-XSS-Protection')[0]?.message).toBe(s.xssOn);
    expect(about(findings, 'Expect-CT')[0]?.message).toBe(s.obsolete);
    expect(about(findings, 'Permissions-Policy')[0]?.message).toBe(s.permissionsFeature);
    expect(about(analyze('server: nginx'), 'Server')).toEqual([]);
    expect(about(analyze('x-xss-protection: 0'), 'X-XSS-Protection')[0]?.status).toBe('good');
  });

  it('checks CORS', () => {
    const cors = (text: string) => about(analyze(text), 'Access-Control-Allow-Origin')[0]?.message;
    expect(cors('access-control-allow-origin: *')).toBe(s.corsAny);
    expect(cors('access-control-allow-origin: *\naccess-control-allow-credentials: true')).toBe(
      s.corsAnyWithCredentials,
    );
    expect(cors('access-control-allow-origin: null')).toBe(s.corsNull);
    expect(cors('access-control-allow-origin: https://a.example')).toBeUndefined();
  });
});

describe('checkCookie', () => {
  it('reports the most serious issue of each cookie, by name only', () => {
    expect(checkCookie('sid=secretvalue; Path=/').message).toBe(s.cookieNoSecure('sid'));
    expect(checkCookie('sid=1; Secure').message).toBe(s.cookieNoHttpOnly('sid'));
    expect(checkCookie('sid=1; Secure; HttpOnly').message).toBe(s.cookieNoSameSite('sid'));
    expect(checkCookie('sid=1; SameSite=None; HttpOnly').message).toBe(s.cookieNoneInsecure('sid'));
    expect(checkCookie('__Host-x=1; Secure; Path=/; Domain=a.example').message).toBe(
      s.cookieHostPrefix('__Host-x'),
    );
    expect(checkCookie('sid=1; secure; httponly; samesite=lax').status).toBe('good');
    expect(checkCookie('sid=1; Secure').message).not.toContain('secretvalue');
  });

  it('names a cookie with Unicode or no name', () => {
    expect(checkCookie('ü🍪=1').message).toBe(s.cookieNoSecure('ü🍪'));
    expect(checkCookie('=1').message).toBe(s.cookieNoSecure('?'));
  });
});

describe('inspect', () => {
  it('builds the readout for the sample', () => {
    const readout = inspect(s.sample);
    // 1 problem (unsafe-inline) and 8 warnings: 100 - 15 - 40 = 45.
    expect(readout.summary).toEqual({ tone: 'danger', text: s.summary('D', 1, 8) });
    const table = readout.sections.find((section) => section.kind === 'table');
    expect(table?.kind === 'table' && table.rows.length).toBeGreaterThan(8);
    expect(readout.sections.some((section) => section.kind === 'code')).toBe(true);
  });

  it('summarises a strong set and suggests nothing', () => {
    const readout = inspect(STRONG);
    expect(readout.summary).toEqual({ tone: 'ok', text: s.summary('A', 0, 0) });
    expect(readout.sections.some((section) => section.kind === 'code')).toBe(false);
  });

  it('notes skipped lines and redirect chains', () => {
    const readout = inspect('HTTP/1.1 302 Found\n\nHTTP/1.1 200 OK\nnot a header\nserver: x');
    const notes = readout.sections.flatMap((section) =>
      section.kind === 'note' ? [section.text] : [],
    );
    expect(notes).toContain(s.lastResponse(2));
    expect(notes).toContain(s.ignoredLines(1));
  });

  it('refuses empty input and text with no headers', () => {
    expect(() => inspect('  \n ')).toThrow(new ToolError(s.empty));
    expect(() => inspect('just some words')).toThrow(new ToolError(s.noHeaders));
  });
});
