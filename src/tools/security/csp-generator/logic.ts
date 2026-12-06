import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutSection, Tone } from '@/lib/readout';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

export type Directive = { name: string; sources: string[] };
export type Policy = { directives: Directive[]; reportOnly: boolean; several: boolean };

export type Severity = 'high' | 'medium' | 'low' | 'info';
export type Finding = { severity: Severity; text: string };

const KNOWN = new Set([
  'default-src',
  'script-src',
  'script-src-elem',
  'script-src-attr',
  'style-src',
  'style-src-elem',
  'style-src-attr',
  'img-src',
  'font-src',
  'connect-src',
  'media-src',
  'object-src',
  'frame-src',
  'child-src',
  'worker-src',
  'manifest-src',
  'fenced-frame-src',
  'base-uri',
  'form-action',
  'frame-ancestors',
  'sandbox',
  'upgrade-insecure-requests',
  'report-uri',
  'report-to',
  'require-trusted-types-for',
  'trusted-types',
  'webrtc',
]);

/** Directives browsers once had and no longer act on. */
const REMOVED = new Set([
  'plugin-types',
  'prefetch-src',
  'referrer',
  'navigate-to',
  'require-sri-for',
  'reflected-xss',
  'disown-opener',
]);

/** What a <meta> tag cannot deliver (CSP Level 3, section 3.3). */
const NOT_IN_META = new Set(['frame-ancestors', 'report-uri', 'sandbox']);

const KEYWORDS = [
  'self',
  'none',
  'unsafe-inline',
  'unsafe-eval',
  'strict-dynamic',
  'unsafe-hashes',
  'wasm-unsafe-eval',
  'report-sample',
];

/*
 * Hosts that serve code which has been shown to defeat host allow-lists:
 * JSONP endpoints, and copies of old script libraries that evaluate markup.
 */
const BYPASS_HOSTS = [
  'ajax.googleapis.com',
  'www.google.com',
  'accounts.google.com',
  'cdnjs.cloudflare.com',
  'cdn.jsdelivr.net',
  'unpkg.com',
  'code.jquery.com',
  'raw.githubusercontent.com',
  'www.youtube.com',
];

const NONCE = /^'nonce-([^']*)'$/;
const HASH = /^'sha(256|384|512)-[A-Za-z0-9+/_-]+={0,2}'$/;
const PLACEHOLDER = '{nonce}';

/**
 * Reads a policy as pasted: the header with or without its name, the value of
 * a <meta> tag, or the tag itself.
 */
export function parsePolicy(text: string): Policy {
  let value = text.trim();
  const meta = /<meta\b[^>]*\bcontent\s*=\s*(["'])([\s\S]*?)\1/i.exec(value);
  if (meta) value = meta[2] ?? '';
  const header = /^content-security-policy(-report-only)?\s*:/i.exec(value);
  const reportOnly = Boolean(header?.[1]);
  if (header) value = value.slice(header[0].length);
  value = value.trim().replace(/^"(.*)"$/s, '$1');
  const [first = '', ...others] = value.split(',');
  const directives: Directive[] = [];
  for (const part of first.split(';')) {
    const [name, ...sources] = part.trim().split(/\s+/).filter(Boolean);
    if (name) directives.push({ name: name.toLowerCase(), sources });
  }
  if (directives.length === 0) throw new ToolError(s.emptyPolicy);
  return { directives, reportOnly, several: others.some((other) => other.trim()) };
}

function sourcesOf(policy: Policy, ...names: string[]): { name: string; sources: string[] } | null {
  for (const name of names) {
    const found = policy.directives.find((directive) => directive.name === name);
    if (found) return found;
  }
  return null;
}

const has = (sources: string[], keyword: string) => sources.includes(`'${keyword}'`);

function hostOf(source: string): string {
  return source
    .replace(/^[a-z][a-z0-9+.-]*:\/\//i, '')
    .replace(/[:/].*$/, '')
    .toLowerCase();
}

function scriptFindings(name: string, sources: string[]): Finding[] {
  const findings: Finding[] = [];
  const nonces = sources.filter((source) => NONCE.test(source));
  const hashed = nonces.length > 0 || sources.some((source) => HASH.test(source));
  const strictDynamic = has(sources, 'strict-dynamic');

  if (has(sources, 'unsafe-inline')) {
    findings.push(
      hashed
        ? { severity: 'info', text: s.unsafeInlineIgnored(name) }
        : { severity: 'high', text: s.unsafeInline(name) },
    );
  }
  if (has(sources, 'unsafe-eval')) findings.push({ severity: 'medium', text: s.unsafeEval(name) });
  if (has(sources, 'unsafe-hashes')) {
    findings.push({ severity: 'medium', text: s.unsafeHashes(name) });
  }
  if (strictDynamic && !hashed) {
    findings.push({ severity: 'medium', text: s.strictDynamicAlone(name) });
  }
  for (const nonce of nonces) {
    const value = NONCE.exec(nonce)?.[1] ?? '';
    // The builder's placeholder stands for a value the server fills in.
    if (value !== PLACEHOLDER && value.length < 16) {
      findings.push({ severity: 'medium', text: s.shortNonce(name) });
      break;
    }
  }

  const hostOrScheme = sources.filter((source) => !source.startsWith("'"));
  if (strictDynamic && hashed) {
    if (hostOrScheme.length > 0) {
      findings.push({ severity: 'info', text: s.ignoredByStrictDynamic(name) });
    }
    return findings;
  }
  for (const source of hostOrScheme) {
    const lower = source.toLowerCase();
    if (lower === '*' || lower === 'https:' || lower === 'http:' || lower === 'https://*') {
      findings.push({ severity: 'high', text: s.wildcard(name, source) });
    } else if (lower === 'data:' || lower === 'blob:') {
      findings.push({
        severity: lower === 'data:' ? 'high' : 'medium',
        text: s.dataScripts(name, source),
      });
    } else if (BYPASS_HOSTS.includes(hostOf(lower))) {
      findings.push({ severity: 'medium', text: s.bypassHost(name, hostOf(lower)) });
    }
  }
  return findings;
}

/** Every finding for a policy, most severe first. */
export function evaluate(policy: Policy): Finding[] {
  const findings: Finding[] = [];
  const seen = new Set<string>();

  if (policy.reportOnly) findings.push({ severity: 'info', text: s.reportOnly });
  if (policy.several) findings.push({ severity: 'info', text: s.severalPolicies });

  for (const { name, sources } of policy.directives) {
    if (seen.has(name)) {
      findings.push({ severity: 'medium', text: s.duplicateDirective(name) });
      continue;
    }
    seen.add(name);
    if (name === 'report-uri') {
      findings.push({ severity: 'info', text: s.deprecated(name, s.reportUriInstead) });
    } else if (name === 'block-all-mixed-content') {
      findings.push({ severity: 'low', text: s.deprecated(name, s.mixedContentInstead) });
    } else if (REMOVED.has(name)) {
      findings.push({ severity: 'low', text: s.deprecated(name, s.removedDirective) });
    } else if (!KNOWN.has(name)) {
      findings.push({ severity: 'medium', text: s.unknownDirective(name) });
    }
    for (const source of sources) {
      const bare = source.toLowerCase();
      if (KEYWORDS.includes(bare) || bare.startsWith('nonce-') || /^sha(256|384|512)-/.test(bare)) {
        findings.push({ severity: 'medium', text: s.unquotedKeyword(name, source) });
      } else if (/^http:\/\//i.test(source)) {
        findings.push({ severity: 'low', text: s.insecureSource(name, source) });
      }
    }
    if (has(sources, 'none') && sources.length > 1) {
      findings.push({ severity: 'low', text: s.noneWithOthers(name) });
    }
  }

  const script = sourcesOf(policy, 'script-src', 'default-src');
  if (!script) findings.push({ severity: 'high', text: s.noScriptPolicy });
  else findings.push(...scriptFindings(script.name, script.sources));
  const element = sourcesOf(policy, 'script-src-elem');
  if (element) findings.push(...scriptFindings(element.name, element.sources));

  const style = sourcesOf(policy, 'style-src', 'default-src');
  if (style && has(style.sources, 'unsafe-inline')) {
    findings.push({ severity: 'low', text: s.styleInline(style.name) });
  }

  const object = sourcesOf(policy, 'object-src', 'default-src');
  if (!object || !(object.sources.length === 1 && has(object.sources, 'none'))) {
    findings.push({ severity: 'medium', text: s.objectSrc });
  }
  if (!seen.has('base-uri')) findings.push({ severity: 'medium', text: s.baseUriMissing });
  if (!seen.has('frame-ancestors')) {
    findings.push({ severity: 'low', text: s.frameAncestorsMissing });
  }
  if (!seen.has('form-action')) findings.push({ severity: 'low', text: s.formActionMissing });
  if (!seen.has('default-src')) findings.push({ severity: 'low', text: s.defaultSrcMissing });

  const order: Record<Severity, number> = { high: 0, medium: 1, low: 2, info: 3 };
  return findings
    .map((finding, index) => ({ finding, index }))
    .sort((a, b) => order[a.finding.severity] - order[b.finding.severity] || a.index - b.index)
    .map(({ finding }) => finding);
}

/** Source tokens from a free-text field, refusing what would break the header. */
export function hostList(text: string): string[] {
  const tokens = text.split(/[\s]+/).filter(Boolean);
  for (const token of tokens) {
    if (/[;,"]/.test(token)) throw new ToolError(s.badSource(token));
  }
  return tokens;
}

function list(...parts: (string | false | string[])[]): string[] {
  return parts.flatMap((part) => (part === false ? [] : Array.isArray(part) ? part : [part]));
}

/** The directives the build form describes, in a conventional order. */
export function buildPolicy(options: Options): Directive[] {
  const keyword = (word: string) => `'${word}'`;
  const choice = (value: string) => (value === 'none' ? keyword('none') : keyword('self'));
  const directives: Directive[] = [{ name: 'default-src', sources: [choice(options.defaultSrc)] }];
  const add = (name: string, sources: string[]) => {
    if (sources.length > 0) directives.push({ name, sources });
  };

  add(
    'script-src',
    list(
      options.scriptNonce && [code`'nonce-${PLACEHOLDER}'`, keyword('strict-dynamic')],
      options.scriptSelf && keyword('self'),
      options.scriptInline && keyword('unsafe-inline'),
      options.scriptEval && keyword('unsafe-eval'),
      hostList(options.scriptHosts),
    ),
  );
  add(
    'style-src',
    list(
      options.styleSelf && keyword('self'),
      options.styleInline && keyword('unsafe-inline'),
      hostList(options.styleHosts),
    ),
  );
  add(
    'img-src',
    list(
      options.imgSelf && keyword('self'),
      options.imgData && 'data:',
      hostList(options.imgHosts),
    ),
  );
  add(
    'font-src',
    list(
      options.fontSelf && keyword('self'),
      options.fontData && 'data:',
      hostList(options.fontHosts),
    ),
  );
  add('connect-src', list(options.connectSelf && keyword('self'), hostList(options.connectHosts)));
  add('frame-src', hostList(options.frameHosts));
  if (options.objectNone) add('object-src', [keyword('none')]);
  if (options.baseUri !== 'omit') add('base-uri', [choice(options.baseUri)]);
  if (options.formAction !== 'omit') add('form-action', [choice(options.formAction)]);
  if (options.frameAncestors !== 'omit') add('frame-ancestors', [choice(options.frameAncestors)]);
  if (options.upgrade) directives.push({ name: 'upgrade-insecure-requests', sources: [] });
  const report = hostList(options.reportUri);
  if (report.length > 0) add('report-uri', report);
  return directives;
}

export function serialize(directives: Directive[]): string {
  return directives.map(({ name, sources }) => [name, ...sources].join(' ')).join('; ');
}

const SEVERITY_TONE: Record<Severity, Tone> = {
  high: 'danger',
  medium: 'warn',
  low: 'info',
  info: 'neutral',
};
const SEVERITY_LABEL: Record<Severity, string> = {
  high: s.high,
  medium: s.medium,
  low: s.low,
  info: s.info,
};

function findingSections(findings: Finding[]): ReadoutSection[] {
  return findings.map((finding) => ({
    kind: 'note',
    tone: SEVERITY_TONE[finding.severity],
    text: s.finding(SEVERITY_LABEL[finding.severity], finding.text),
  }));
}

function summaryOf(findings: Finding[]): Readout['summary'] {
  const count = (severity: Severity) =>
    findings.filter((finding) => finding.severity === severity).length;
  const high = count('high');
  const medium = count('medium');
  const low = count('low');
  if (high + medium + low === 0) return { tone: 'ok', text: s.noIssues };
  return {
    tone: high > 0 ? 'danger' : medium > 0 ? 'warn' : 'info',
    text: s.summary(high, medium, low),
  };
}

function directiveTable(directives: Directive[]): ReadoutSection {
  return {
    kind: 'table',
    title: s.directives,
    columns: [s.directive, s.sources],
    rows: directives.map(({ name, sources }) => [name, sources.join(' ') || s.noSources]),
  };
}

function escapeAttribute(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

export function cspReadout(options: Options): Readout {
  if (options.mode === 'check') {
    if (!options.policy.trim()) throw new ToolError(s.emptyPolicy);
    const policy = parsePolicy(options.policy);
    const findings = evaluate(policy);
    return {
      summary: summaryOf(findings),
      sections: [...findingSections(findings), directiveTable(policy.directives)],
    };
  }

  const directives = buildPolicy(options);
  const value = serialize(directives);
  const metaValue = serialize(directives.filter(({ name }) => !NOT_IN_META.has(name)));
  const findings = evaluate({ directives, reportOnly: false, several: false });
  const sections: ReadoutSection[] = [
    { kind: 'code', title: s.header, text: code`Content-Security-Policy: ${value}`, wrap: true },
    {
      kind: 'code',
      title: s.meta,
      text: code`<meta http-equiv="Content-Security-Policy" content="${escapeAttribute(metaValue)}">`,
      wrap: true,
    },
  ];
  if (metaValue !== value) sections.push({ kind: 'note', tone: 'info', text: s.metaNote });
  sections.push(
    {
      kind: 'code',
      title: s.nginx,
      text: code`add_header Content-Security-Policy "${value.replace(/"/g, '\\"')}" always;`,
      wrap: true,
    },
    {
      kind: 'code',
      title: s.apache,
      text: code`Header always set Content-Security-Policy "${value.replace(/"/g, '\\"')}"`,
      wrap: true,
    },
  );
  if (options.scriptNonce) sections.push({ kind: 'note', tone: 'info', text: s.nonceNote });
  sections.push(...findingSections(findings));
  return { summary: summaryOf(findings), sections };
}
