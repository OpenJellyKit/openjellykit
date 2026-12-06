import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutSection, Tone } from '@/lib/readout';
import { code } from '@/lib/strings';
import { s } from './strings';

export type Status = 'good' | 'warn' | 'bad' | 'info';

export type Finding = {
  /** The header the finding is about, as it is usually written. */
  header: string;
  status: Status;
  message: string;
  /** A header line that would fix it, when there is a standard one. */
  fix?: string;
};

export type ParsedHeaders = {
  /** Lower-case name to every value it was sent with, in order. */
  headers: Map<string, string[]>;
  /** Number of HTTP responses in the paste (a redirect chain has several). */
  responses: number;
  /** Lines that were neither a header, a status line nor blank. */
  ignored: number;
};

const NAME = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;
const STATUS_LINE = /^HTTP\/\d(?:\.\d)?\s+\d{3}\b/i;

/**
 * Reads pasted response headers. Accepts raw responses, the "name: value"
 * lines a browser's network panel copies, and curl -v output ("< name: value").
 * When several responses are pasted (curl -L), only the last one is kept.
 */
export function parseHeaders(text: string): ParsedHeaders {
  let headers = new Map<string, string[]>();
  let responses = 0;
  let ignored = 0;
  let last: { name: string; index: number } | null = null;
  const lines = text.split(/\r\n|\r|\n/);
  // A paste indented as a whole (copied from a document or an email) is read
  // from its least indented line, so that only deeper lines count as folded.
  let indent = Infinity;
  for (const raw of lines) {
    const line = raw.replace(/^<\s?/, '');
    if (/^[>*]/.test(raw) || line.trim() === '') continue;
    indent = Math.min(indent, /^[ \t]*/.exec(line)?.[0].length ?? 0);
  }
  if (indent === Infinity) indent = 0;
  for (const raw of lines) {
    // curl -v marks request lines with ">" and its own remarks with "*".
    if (/^[>*]/.test(raw)) {
      ignored += 1;
      last = null;
      continue;
    }
    const line = raw.replace(/^<\s?/, '').slice(indent);
    if (line.trim() === '') {
      last = null;
      continue;
    }
    if (STATUS_LINE.test(line.trim())) {
      responses += 1;
      headers = new Map();
      last = null;
      continue;
    }
    // Obsolete line folding: a line starting with white space continues the previous value.
    if (/^[ \t]/.test(line) && last) {
      const values = headers.get(last.name);
      if (values) values[last.index] = `${values[last.index] ?? ''} ${line.trim()}`;
      continue;
    }
    const colon = line.indexOf(':');
    const name = colon > 0 ? line.slice(0, colon).trim() : '';
    if (!NAME.test(name)) {
      ignored += 1;
      last = null;
      continue;
    }
    const key = name.toLowerCase();
    const values = headers.get(key) ?? [];
    values.push(line.slice(colon + 1).trim());
    headers.set(key, values);
    last = { name: key, index: values.length - 1 };
  }
  return { headers, responses, ignored };
}

type Directives = Map<string, string[]>;

/** Splits one policy into directives. A repeated directive is ignored, as browsers do. */
export function parseCsp(policy: string): Directives {
  const directives: Directives = new Map();
  for (const part of policy.split(';')) {
    const [name, ...sources] = part.trim().split(/\s+/);
    if (!name) continue;
    const key = name.toLowerCase();
    if (!directives.has(key)) directives.set(key, sources);
  }
  return directives;
}

const NONCE_OR_HASH = /^'(?:nonce-|sha256-|sha384-|sha512-)/i;
const BROAD_SOURCES = new Set(['*', 'http:', 'https:', 'data:', 'blob:']);

function checkCsp(values: string[] | undefined, reportOnly: string[] | undefined): Finding[] {
  const header = code`Content-Security-Policy`;
  if (!values || values.length === 0) {
    const fix = code`Content-Security-Policy: default-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'self'`;
    if (reportOnly && reportOnly.length > 0) {
      return [{ header, status: 'warn', message: s.cspReportOnly, fix }];
    }
    return [{ header, status: 'bad', message: s.cspMissing, fix }];
  }
  // Several policies all apply: a resource must pass every one. A weakness
  // counts only when no policy closes it.
  const policies = values.map(parseCsp);
  const findings: Finding[] = [];
  const scriptOf = (p: Directives) => p.get('script-src') ?? p.get('default-src');
  const restricting = policies.filter((p) => scriptOf(p) !== undefined);
  if (restricting.length === 0) {
    findings.push({ header, status: 'bad', message: s.cspNoScript });
  } else {
    const all = restricting.map((p) => (scriptOf(p) ?? []).map((v) => v.toLowerCase()));
    const everyPolicy = (test: (sources: string[]) => boolean) => all.every(test);
    if (
      everyPolicy(
        (src) =>
          src.includes("'unsafe-inline'") &&
          !src.some((v) => NONCE_OR_HASH.test(v)) &&
          !src.includes("'strict-dynamic'"),
      )
    ) {
      findings.push({ header, status: 'bad', message: s.cspUnsafeInline });
    }
    if (everyPolicy((src) => src.includes("'unsafe-eval'"))) {
      findings.push({ header, status: 'warn', message: s.cspUnsafeEval });
    }
    const broad = all.every(
      (src) => src.some((v) => BROAD_SOURCES.has(v)) && !src.includes("'strict-dynamic'"),
    )
      ? all[0]?.find((v) => BROAD_SOURCES.has(v))
      : undefined;
    if (broad) findings.push({ header, status: 'bad', message: s.cspWildcard(broad) });
  }
  if (!policies.some((p) => p.has('object-src') || p.has('default-src'))) {
    findings.push({ header, status: 'warn', message: s.cspNoObject });
  }
  if (!policies.some((p) => p.has('base-uri'))) {
    findings.push({ header, status: 'warn', message: s.cspNoBase });
  }
  if (findings.length === 0) findings.push({ header, status: 'good', message: s.cspGood });
  return findings;
}

function checkHsts(values: string[] | undefined): Finding {
  const header = code`Strict-Transport-Security`;
  const fix = code`Strict-Transport-Security: max-age=63072000; includeSubDomains; preload`;
  const value = values?.[0];
  if (value === undefined) return { header, status: 'bad', message: s.hstsMissing, fix };
  const directives = value.split(';').map((d) => d.trim().toLowerCase());
  const maxAge = directives
    .map((d) => /^max-age\s*=\s*"?(\d+)"?$/.exec(d)?.[1])
    .find((v) => v !== undefined);
  if (maxAge === undefined) return { header, status: 'bad', message: s.hstsNoMaxAge, fix };
  const seconds = Number(maxAge);
  if (seconds === 0) return { header, status: 'bad', message: s.hstsZero, fix };
  if (seconds < 31_536_000) {
    const days = String(Math.floor(seconds / 86_400));
    return { header, status: 'warn', message: s.hstsShort(days), fix };
  }
  if (!directives.includes('includesubdomains')) {
    return { header, status: 'info', message: s.hstsNoSub };
  }
  return { header, status: 'good', message: s.hstsGood };
}

const ANY_FRAMER = new Set(['*', 'http:', 'https:']);

function checkFraming(xfo: string[] | undefined, csp: string[] | undefined): Finding {
  const header = code`X-Frame-Options`;
  const fix = code`Content-Security-Policy: frame-ancestors 'self'`;
  const ancestors = (csp ?? []).flatMap((policy) => {
    const sources = parseCsp(policy).get('frame-ancestors');
    return sources ? [sources.map((v) => v.toLowerCase())] : [];
  });
  if (ancestors.length > 0) {
    // Every policy applies, so framing is open only when each one allows any host.
    const open = ancestors.every((sources) => sources.some((v) => ANY_FRAMER.has(v)))
      ? ancestors[0]?.find((v) => ANY_FRAMER.has(v))
      : undefined;
    const cspHeader = code`CSP frame-ancestors`;
    if (open) return { header: cspHeader, status: 'bad', message: s.frameAnyByCsp(open), fix };
    return { header: cspHeader, status: 'good', message: s.frameByCsp };
  }
  const value = xfo?.[0]?.trim();
  if (value === undefined) return { header, status: 'bad', message: s.frameMissing, fix };
  const upper = value.toUpperCase();
  if (upper === 'DENY' || upper === 'SAMEORIGIN') {
    return { header, status: 'good', message: s.frameGood };
  }
  if (upper.startsWith('ALLOW-FROM')) {
    return { header, status: 'warn', message: s.frameAllowFrom, fix };
  }
  return { header, status: 'bad', message: s.frameInvalid(value), fix };
}

function checkNosniff(values: string[] | undefined): Finding {
  const header = code`X-Content-Type-Options`;
  const fix = code`X-Content-Type-Options: nosniff`;
  const value = values?.[0]?.trim();
  if (value === undefined) return { header, status: 'warn', message: s.nosniffMissing, fix };
  if (value.toLowerCase() !== 'nosniff') {
    return { header, status: 'warn', message: s.nosniffInvalid(value), fix };
  }
  return { header, status: 'good', message: s.nosniffGood };
}

const REFERRER_POLICIES = new Set([
  'no-referrer',
  'no-referrer-when-downgrade',
  'origin',
  'origin-when-cross-origin',
  'same-origin',
  'strict-origin',
  'strict-origin-when-cross-origin',
  'unsafe-url',
]);

function checkReferrer(values: string[] | undefined): Finding {
  const header = code`Referrer-Policy`;
  const fix = code`Referrer-Policy: strict-origin-when-cross-origin`;
  if (!values || values.length === 0) return { header, status: 'info', message: s.referrerMissing };
  // The header may list several policies; browsers use the last one they recognise.
  const tokens = values.flatMap((v) => v.split(',')).map((t) => t.trim().toLowerCase());
  const known = tokens.filter((t) => REFERRER_POLICIES.has(t));
  const policy = known[known.length - 1];
  if (policy === undefined) {
    return { header, status: 'warn', message: s.referrerUnknown(values.join(', ')), fix };
  }
  if (policy === 'unsafe-url') return { header, status: 'bad', message: s.referrerUnsafe, fix };
  if (policy === 'no-referrer-when-downgrade') {
    return { header, status: 'warn', message: s.referrerDowngrade, fix };
  }
  return { header, status: 'good', message: s.referrerGood(policy) };
}

function checkPermissions(pp: string[] | undefined, fp: string[] | undefined): Finding {
  const header = code`Permissions-Policy`;
  const fix = code`Permissions-Policy: camera=(), microphone=(), geolocation=()`;
  if (pp && pp.length > 0) return { header, status: 'good', message: s.permissionsGood };
  if (fp && fp.length > 0) return { header, status: 'warn', message: s.permissionsFeature, fix };
  return { header, status: 'info', message: s.permissionsMissing, fix };
}

function checkCoop(values: string[] | undefined): Finding {
  const header = code`Cross-Origin-Opener-Policy`;
  const fix = code`Cross-Origin-Opener-Policy: same-origin`;
  const value = values?.[0]?.trim().toLowerCase();
  if (value === undefined) return { header, status: 'info', message: s.coopMissing, fix };
  if (value === 'unsafe-none') return { header, status: 'info', message: s.coopUnsafe, fix };
  return { header, status: 'good', message: s.coopGood(value) };
}

function checkXss(values: string[] | undefined): Finding | null {
  const value = values?.[0]?.trim();
  if (value === undefined) return null;
  const header = code`X-XSS-Protection`;
  if (value.startsWith('0')) return { header, status: 'good', message: s.xssOff };
  return { header, status: 'warn', message: s.xssOn, fix: code`X-XSS-Protection: 0` };
}

function checkDisclosure(headers: Map<string, string[]>): Finding[] {
  const findings: Finding[] = [];
  const server = headers.get('server')?.[0];
  if (server && /\d/.test(server)) {
    findings.push({ header: code`Server`, status: 'warn', message: s.serverVersion(server) });
  }
  const powered = headers.get('x-powered-by')?.[0];
  if (powered) {
    findings.push({ header: code`X-Powered-By`, status: 'warn', message: s.poweredBy(powered) });
  }
  for (const [key, header] of [
    ['x-aspnet-version', code`X-AspNet-Version`],
    ['x-aspnetmvc-version', code`X-AspNetMvc-Version`],
  ] as const) {
    const value = headers.get(key)?.[0];
    if (value) findings.push({ header, status: 'warn', message: s.versionHeader(value) });
  }
  for (const [key, header] of [
    ['expect-ct', code`Expect-CT`],
    ['public-key-pins', code`Public-Key-Pins`],
    ['public-key-pins-report-only', code`Public-Key-Pins-Report-Only`],
  ] as const) {
    if (headers.has(key)) findings.push({ header, status: 'info', message: s.obsolete });
  }
  return findings;
}

/** One finding per cookie: its most serious issue, or that it is well set. */
export function checkCookie(value: string): Finding {
  const header = code`Set-Cookie`;
  const [pair = '', ...rawAttributes] = value.split(';');
  const name = pair.split('=')[0]?.trim() || '?';
  const attributes = rawAttributes.map((a) => a.trim().toLowerCase());
  const has = (attribute: string) =>
    attributes.some((a) => a === attribute || a.startsWith(`${attribute}=`));
  const sameSite = attributes
    .find((a) => a.startsWith('samesite='))
    ?.slice('samesite='.length)
    .trim();
  const secure = has('secure');
  if (name.startsWith('__Host-') && (!secure || has('domain') || !attributes.includes('path=/'))) {
    return { header, status: 'bad', message: s.cookieHostPrefix(name) };
  }
  if (sameSite === 'none' && !secure) {
    return { header, status: 'bad', message: s.cookieNoneInsecure(name) };
  }
  if (!secure) return { header, status: 'warn', message: s.cookieNoSecure(name) };
  if (!has('httponly')) return { header, status: 'info', message: s.cookieNoHttpOnly(name) };
  if (sameSite === undefined) return { header, status: 'info', message: s.cookieNoSameSite(name) };
  return { header, status: 'good', message: s.cookieGood(name) };
}

function checkCors(headers: Map<string, string[]>): Finding | null {
  const origin = headers.get('access-control-allow-origin')?.[0]?.trim();
  if (origin === undefined) return null;
  const header = code`Access-Control-Allow-Origin`;
  const credentials = headers.get('access-control-allow-credentials')?.[0]?.trim().toLowerCase();
  if (origin === '*') {
    return credentials === 'true'
      ? { header, status: 'bad', message: s.corsAnyWithCredentials }
      : { header, status: 'info', message: s.corsAny };
  }
  if (origin.toLowerCase() === 'null') return { header, status: 'bad', message: s.corsNull };
  return null;
}

/** Every finding for a set of headers, most important headers first. */
export function analyzeHeaders(headers: Map<string, string[]>): Finding[] {
  const csp = headers.get('content-security-policy');
  const findings: Finding[] = [
    checkHsts(headers.get('strict-transport-security')),
    ...checkCsp(csp, headers.get('content-security-policy-report-only')),
    checkFraming(headers.get('x-frame-options'), csp),
    checkNosniff(headers.get('x-content-type-options')),
    checkReferrer(headers.get('referrer-policy')),
    checkPermissions(headers.get('permissions-policy'), headers.get('feature-policy')),
    checkCoop(headers.get('cross-origin-opener-policy')),
  ];
  const xss = checkXss(headers.get('x-xss-protection'));
  if (xss) findings.push(xss);
  const cors = checkCors(headers);
  if (cors) findings.push(cors);
  findings.push(...checkDisclosure(headers));
  for (const cookie of headers.get('set-cookie') ?? []) findings.push(checkCookie(cookie));
  return findings;
}

/** A rough letter grade from the findings: 15 points per problem, 5 per warning. */
export function gradeOf(findings: readonly Finding[]): string {
  const bad = findings.filter((f) => f.status === 'bad').length;
  const warn = findings.filter((f) => f.status === 'warn').length;
  const score = Math.max(0, 100 - 15 * bad - 5 * warn);
  if (score >= 90) return 'A';
  if (score >= 75) return 'B';
  if (score >= 60) return 'C';
  if (score >= 40) return 'D';
  return 'F';
}

const STATUS_WORD: Record<Status, string> = {
  good: s.good,
  warn: s.warn,
  bad: s.bad,
  info: s.info,
};

const GRADE_TONE: Record<string, Tone> = { A: 'ok', B: 'ok', C: 'warn', D: 'danger', F: 'danger' };

export function inspect(text: string): Readout {
  if (text.trim() === '') throw new ToolError(s.empty);
  const parsed = parseHeaders(text);
  if (parsed.headers.size === 0) throw new ToolError(s.noHeaders);
  const findings = analyzeHeaders(parsed.headers);
  const grade = gradeOf(findings);
  const bad = findings.filter((f) => f.status === 'bad').length;
  const warn = findings.filter((f) => f.status === 'warn').length;
  const fixes = [...new Set(findings.flatMap((f) => (f.fix ? [f.fix] : [])))];

  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.grade, value: grade, hint: s.gradeHint },
        { label: s.problems, value: String(bad) },
        { label: s.warnings, value: String(warn) },
        { label: s.headersRead, value: String(parsed.headers.size) },
      ],
    },
  ];
  if (parsed.responses > 1) {
    sections.push({ kind: 'note', tone: 'info', text: s.lastResponse(parsed.responses) });
  }
  sections.push({
    kind: 'table',
    title: s.findings,
    columns: [s.colHeader, s.colResult, s.colFinding],
    rows: findings.map((f) => [f.header, STATUS_WORD[f.status], f.message]),
  });
  if (fixes.length > 0) {
    sections.push({ kind: 'code', title: s.suggested, text: fixes.join('\n'), wrap: true });
    sections.push({ kind: 'note', tone: 'neutral', text: s.suggestedNote });
  }
  if (parsed.ignored > 0) {
    sections.push({ kind: 'note', tone: 'neutral', text: s.ignoredLines(parsed.ignored) });
  }
  return {
    summary: { tone: GRADE_TONE[grade] ?? 'neutral', text: s.summary(grade, bad, warn) },
    sections,
  };
}
