import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import {
  buildPolicy,
  cspReadout,
  evaluate,
  hostList,
  parsePolicy,
  serialize,
  type Finding,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const DEFAULTS = defaultValues(fields) as Options;
const build = (changes: Partial<Options> = {}) => ({ ...DEFAULTS, ...changes });
const check = (policy: string) => evaluate(parsePolicy(policy));
const texts = (findings: Finding[]) => findings.map((finding) => finding.text);

describe('buildPolicy', () => {
  it('builds a locked-down policy from the defaults, with nothing to report', () => {
    const policy = serialize(buildPolicy(DEFAULTS));
    expect(policy).toBe(
      "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests",
    );
    expect(cspReadout(DEFAULTS).summary).toEqual({ tone: 'ok', text: s.noIssues });
  });

  it('applies every option', () => {
    const policy = serialize(
      buildPolicy(
        build({
          defaultSrc: 'none',
          scriptNonce: true,
          scriptInline: true,
          scriptEval: true,
          scriptHosts: 'https://cdn.example.com  *.example.org',
          styleSelf: false,
          styleInline: true,
          styleHosts: 'https://fonts.example.net',
          imgSelf: false,
          imgData: false,
          imgHosts: '',
          fontData: true,
          fontHosts: 'https://fonts.example.net',
          connectSelf: false,
          connectHosts: 'wss://live.example.com',
          frameHosts: 'https://www.youtube-nocookie.com',
          objectNone: false,
          baseUri: 'none',
          formAction: 'omit',
          frameAncestors: 'self',
          upgrade: false,
          reportUri: 'https://example.com/csp',
        }),
      ),
    );
    expect(policy).toBe(
      "default-src 'none'; script-src 'nonce-{nonce}' 'strict-dynamic' 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.example.com *.example.org; style-src 'unsafe-inline' https://fonts.example.net; font-src 'self' data: https://fonts.example.net; connect-src wss://live.example.com; frame-src https://www.youtube-nocookie.com; base-uri 'none'; frame-ancestors 'self'; report-uri https://example.com/csp",
    );
  });

  it('refuses a source that would break the header', () => {
    expect(() => buildPolicy(build({ scriptHosts: 'a.com;b.com' }))).toThrow(
      s.badSource('a.com;b.com'),
    );
    expect(() => hostList('"x"')).toThrow(s.badSource('"x"'));
    expect(hostList('  a.com\tb.com\n')).toEqual(['a.com', 'b.com']);
  });

  it('writes the header, a meta tag without the directives meta cannot carry, and server lines', () => {
    const readout = cspReadout(
      build({ reportUri: 'https://example.com/r', frameHosts: 'https://example.com/e?a=1&b=2' }),
    );
    const code = readout.sections.filter((section) => section.kind === 'code');
    const [header, meta, nginx, apache] = code.map((section) =>
      section.kind === 'code' ? section.text : '',
    );
    expect(header).toMatch(/^Content-Security-Policy: default-src 'self';/);
    expect(header).toContain('frame-ancestors');
    expect(meta).not.toContain('frame-ancestors');
    expect(meta).not.toContain('report-uri');
    expect(meta).toContain('a=1&amp;b=2');
    expect(nginx).toMatch(/^add_header Content-Security-Policy ".*" always;$/);
    expect(apache).toMatch(/^Header always set Content-Security-Policy ".*"$/);
    expect(JSON.stringify(readout)).toContain(s.metaNote);
  });

  it('reports the risks of what was chosen, but not the nonce placeholder', () => {
    const readout = cspReadout(
      build({ scriptInline: true, scriptHosts: 'https://cdn.jsdelivr.net' }),
    );
    expect(readout.summary?.tone).toBe('danger');
    const json = JSON.stringify(readout);
    expect(json).toContain(s.unsafeInline('script-src'));
    expect(json).toContain(s.bypassHost('script-src', 'cdn.jsdelivr.net'));
    const nonce = JSON.stringify(cspReadout(build({ scriptNonce: true })));
    expect(cspReadout(build({ scriptNonce: true })).sections).toContainEqual({
      kind: 'note',
      tone: 'info',
      text: s.nonceNote,
    });
    expect(nonce).not.toContain(s.shortNonce('script-src'));
  });
});

describe('parsePolicy', () => {
  it('reads a bare value, a header line, a report-only header and a meta tag', () => {
    const value = "default-src 'self'; img-src *";
    for (const text of [
      value,
      `Content-Security-Policy: ${value}`,
      `content-security-policy:${value};`,
      `<meta http-equiv="Content-Security-Policy" content="${value}">`,
      `"${value}"`,
    ]) {
      expect(parsePolicy(text).directives).toEqual([
        { name: 'default-src', sources: ["'self'"] },
        { name: 'img-src', sources: ['*'] },
      ]);
    }
    expect(parsePolicy(`Content-Security-Policy-Report-Only: ${value}`).reportOnly).toBe(true);
  });

  it('lower-cases directive names, keeps sources and notes several policies', () => {
    const policy = parsePolicy("Script-SRC 'self' https://A.example; , img-src 'none'");
    expect(policy.directives).toEqual([
      { name: 'script-src', sources: ["'self'", 'https://A.example'] },
    ]);
    expect(policy.several).toBe(true);
  });

  it('refuses an empty policy', () => {
    expect(() => parsePolicy('  ;  ; ')).toThrow(s.emptyPolicy);
    expect(() => cspReadout(build({ mode: 'check', policy: ' ' }))).toThrow(s.emptyPolicy);
  });
});

describe('evaluate', () => {
  it('passes a strict nonce-based policy with only notes and low findings', () => {
    const findings = check(
      "script-src 'nonce-r4nd0mR4nd0mR4nd0m' 'strict-dynamic' https: 'unsafe-inline'; object-src 'none'; base-uri 'none'",
    );
    expect(
      findings.every((finding) => finding.severity === 'info' || finding.severity === 'low'),
    ).toBe(true);
    expect(texts(findings)).toContain(s.unsafeInlineIgnored('script-src'));
    expect(texts(findings)).toContain(s.ignoredByStrictDynamic('script-src'));
  });

  it('flags a weak policy, most severe first', () => {
    const findings = check(
      "default-src *; script-src 'self' 'unsafe-inline' 'unsafe-eval' cdn.jsdelivr.net http://evil.example",
    );
    expect(findings[0]).toEqual({ severity: 'high', text: s.unsafeInline('script-src') });
    expect(texts(findings)).toEqual(
      expect.arrayContaining([
        s.unsafeEval('script-src'),
        s.bypassHost('script-src', 'cdn.jsdelivr.net'),
        s.insecureSource('script-src', 'http://evil.example'),
        s.objectSrc,
        s.baseUriMissing,
        s.frameAncestorsMissing,
        s.formActionMissing,
      ]),
    );
    const order = findings.map((finding) => finding.severity);
    expect(order).toEqual(
      [...order].sort(
        (a, b) =>
          ['high', 'medium', 'low', 'info'].indexOf(a) -
          ['high', 'medium', 'low', 'info'].indexOf(b),
      ),
    );
  });

  it('flags missing script control, wildcards and data: scripts', () => {
    expect(texts(check("img-src 'self'"))).toContain(s.noScriptPolicy);
    expect(texts(check("default-src 'self'; script-src https:"))).toContain(
      s.wildcard('script-src', 'https:'),
    );
    expect(texts(check('default-src *'))).toContain(s.wildcard('default-src', '*'));
    expect(texts(check("script-src 'self' data:"))).toContain(s.dataScripts('script-src', 'data:'));
    expect(texts(check("script-src 'strict-dynamic'"))).toContain(
      s.strictDynamicAlone('script-src'),
    );
    expect(texts(check("script-src 'nonce-abc'"))).toContain(s.shortNonce('script-src'));
    expect(texts(check("script-src-elem 'unsafe-inline'; script-src 'self'"))).toContain(
      s.unsafeInline('script-src-elem'),
    );
  });

  it('catches typos, unquoted keywords, duplicates and old directives', () => {
    const findings = texts(
      check(
        "default-src self; scirpt-src 'self'; img-src 'none' https://x.example; default-src 'none'; report-uri /r; block-all-mixed-content; plugin-types application/pdf",
      ),
    );
    expect(findings).toEqual(
      expect.arrayContaining([
        s.unquotedKeyword('default-src', 'self'),
        s.unknownDirective('scirpt-src'),
        s.noneWithOthers('img-src'),
        s.duplicateDirective('default-src'),
        s.deprecated('report-uri', s.reportUriInstead),
        s.deprecated('block-all-mixed-content', s.mixedContentInstead),
        s.deprecated('plugin-types', s.removedDirective),
      ]),
    );
  });

  it('notes report-only policies and inline styles', () => {
    const findings = texts(
      evaluate(
        parsePolicy(
          "Content-Security-Policy-Report-Only: default-src 'self'; style-src 'self' 'unsafe-inline'",
        ),
      ),
    );
    expect(findings).toContain(s.reportOnly);
    expect(findings).toContain(s.styleInline('style-src'));
  });

  it('handles a large hostile policy quickly', () => {
    const huge = Array.from({ length: 2000 }, (_, index) => `x-${index} ${'a'.repeat(5)}`).join(
      ';',
    );
    const started = Date.now();
    expect(check(`default-src 'self'; ${huge}`).length).toBeGreaterThan(2000);
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it('summarises a checked policy and lists its directives', () => {
    const readout = cspReadout(
      build({ mode: 'check', policy: "default-src 'self'; script-src 'self' 'unsafe-inline'" }),
    );
    expect(readout.summary?.tone).toBe('danger');
    const table = readout.sections.find((section) => section.kind === 'table');
    expect(table?.kind === 'table' ? table.rows : []).toEqual([
      ['default-src', "'self'"],
      ['script-src', "'self' 'unsafe-inline'"],
    ]);
  });
});
