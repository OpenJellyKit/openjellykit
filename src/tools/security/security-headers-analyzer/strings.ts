import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('security/security-headers-analyzer', {
  inputLabel: 'Response headers',
  placeholder: 'HTTP/2 200\ncontent-type: text/html\nstrict-transport-security: max-age=63072000',
  resultTitle: 'Analysis',
  emptyHint:
    'Paste the response headers of a page: from your browser’s network panel, from curl -I, or from a server log. Nothing is fetched; only what you paste is read.',
  sample:
    "HTTP/2 200\ndate: Tue, 03 Nov 2026 09:12:44 GMT\ncontent-type: text/html; charset=utf-8\nserver: nginx/1.24.0\nx-powered-by: Express\nstrict-transport-security: max-age=86400\ncontent-security-policy: default-src 'self'; script-src 'self' 'unsafe-inline' https://cdn.example.net; img-src * data:\nx-frame-options: SAMEORIGIN\nx-xss-protection: 1; mode=block\nreferrer-policy: no-referrer-when-downgrade\nset-cookie: session=4f9c2a; Path=/; HttpOnly\nset-cookie: theme=dark; Path=/; Secure; SameSite=Lax\ncache-control: no-cache",

  empty: 'Paste some response headers first.',
  noHeaders:
    'No headers found. Paste lines of the form “name: value”, as a browser’s network panel or curl -I shows them.',

  grade: 'Grade',
  gradeHint: 'By this tool’s rules, not a standard',
  problems: 'Problems',
  warnings: 'Warnings',
  headersRead: 'Headers read',
  findings: 'Findings',
  colHeader: 'Header',
  colResult: 'Result',
  colFinding: 'Finding',
  good: 'Good',
  warn: 'Warning',
  bad: 'Problem',
  info: 'Note',
  suggested: 'Suggested headers to add or change',
  suggestedNote:
    'Suggestions are starting points. Test a Content-Security-Policy in report-only mode first: a policy that is too strict breaks pages.',
  lastResponse: (count: number) =>
    `${pluralize(count, 'response')} found, as from a redirect chain. Only the last one, the page that was finally served, is analysed.`,
  summary: (grade: string, problems: number, warnings: number) =>
    `Grade ${grade}: ${pluralize(problems, 'problem')}, ${pluralize(warnings, 'warning')}.`,
  ignoredLines: (count: number) =>
    `${pluralize(count, 'line')} did not look like a header and ${count === 1 ? 'was' : 'were'} skipped.`,

  hstsMissing:
    'Missing. A browser may still connect over plain HTTP, where traffic can be read and changed.',
  hstsNoMaxAge: 'Has no valid max-age, so browsers ignore it.',
  hstsZero: 'max-age=0 tells browsers to forget the HTTPS-only rule for this site.',
  hstsShort: (days: string) =>
    `max-age is only ${days} days. Use at least one year, so that a returning visitor is always protected.`,
  hstsNoSub: 'Good max-age, but subdomains are not covered (no includeSubDomains).',
  hstsGood: 'Browsers will use HTTPS only, for at least a year.',

  cspMissing:
    'Missing. Nothing limits where scripts, styles and frames may come from, so an injected script runs.',
  cspReportOnly:
    'Only a report-only policy is sent: violations are reported but nothing is blocked.',
  cspUnsafeInline:
    "Scripts allow 'unsafe-inline' with no nonce or hash, which lets injected inline scripts run.",
  cspUnsafeEval: "Scripts allow 'unsafe-eval', so strings can be run as code.",
  cspWildcard: (source: string) =>
    `Scripts may load from ${source}, which allows almost any host and defeats the policy.`,
  cspNoScript: 'Neither script-src nor default-src is set, so scripts are not restricted.',
  cspNoObject:
    "No object-src or default-src: plugins and embedded objects are not restricted. Add object-src 'none'.",
  cspNoBase:
    "No base-uri: an injected <base> tag could redirect every relative script URL. Add base-uri 'self'.",
  cspGood: 'A policy restricts where scripts may come from.',

  frameMissing:
    'Neither X-Frame-Options nor CSP frame-ancestors is set, so other sites may frame this page (clickjacking).',
  frameAllowFrom: 'ALLOW-FROM is ignored by current browsers. Use CSP frame-ancestors instead.',
  frameInvalid: (value: string) =>
    `“${value}” is not a value browsers understand. Use DENY or SAMEORIGIN.`,
  frameGood: 'Framing by other sites is restricted.',
  frameByCsp: 'Framing is controlled by CSP frame-ancestors.',
  frameAnyByCsp: (source: string) =>
    `frame-ancestors allows ${source}, so almost any site may frame this page (clickjacking).`,

  nosniffMissing:
    'Missing. Browsers may guess a different type for a response and run it as script or style.',
  nosniffInvalid: (value: string) => `“${value}” has no effect. The only valid value is nosniff.`,
  nosniffGood: 'Browsers will not guess content types.',

  referrerMissing:
    'Not set. Current browsers then use strict-origin-when-cross-origin, which is reasonable.',
  referrerUnsafe:
    'unsafe-url sends the full address, query string included, to every site, even over HTTP.',
  referrerDowngrade:
    'no-referrer-when-downgrade sends the full address, query string included, to other sites.',
  referrerGood: (value: string) => `${value} limits what other sites learn from links.`,
  referrerUnknown: (value: string) => `“${value}” is not a policy browsers recognise.`,

  permissionsMissing:
    'Not set. Consider turning off powerful features the site does not use, such as camera, microphone and geolocation.',
  permissionsFeature:
    'Feature-Policy was replaced by Permissions-Policy, which uses a different syntax.',
  permissionsGood: 'Restricts which browser features the page and its frames may use.',

  coopMissing:
    'Not set. same-origin keeps pages from other sites from holding a reference to this window.',
  coopGood: (value: string) => `${value}: windows opened across sites are kept apart.`,
  coopUnsafe: 'unsafe-none is the default and offers no isolation.',

  xssOn:
    'This deprecated filter is ignored by current browsers and could be abused in old ones. Send 0 or remove it.',
  xssOff: 'Turned off, which is the recommended setting for this deprecated header.',

  serverVersion: (value: string) =>
    `“${value}” reveals the software version, which helps an attacker pick an exploit.`,
  poweredBy: (value: string) => `Reveals “${value}”. Remove this header.`,
  versionHeader: (value: string) => `Reveals the framework version (${value}). Remove this header.`,
  obsolete: 'Obsolete: browsers no longer act on it. Remove it.',

  cookieNoSecure: (name: string) =>
    `Cookie “${name}” lacks Secure, so it can be sent over plain HTTP.`,
  cookieNoHttpOnly: (name: string) =>
    `Cookie “${name}” lacks HttpOnly, so scripts can read it. Fine for a preference, not for a session.`,
  cookieNoSameSite: (name: string) =>
    `Cookie “${name}” has no SameSite. Chromium treats it as Lax; Safari and Firefox send it with cross-site requests.`,
  cookieNoneInsecure: (name: string) =>
    `Cookie “${name}” sets SameSite=None without Secure, so browsers refuse it.`,
  cookieHostPrefix: (name: string) =>
    `Cookie “${name}” uses the __Host- prefix but lacks Secure or Path=/, or sets Domain, so browsers refuse it.`,
  cookieGood: (name: string) => `Cookie “${name}” is Secure, HttpOnly and has SameSite.`,

  corsAnyWithCredentials:
    'Any origin with credentials: browsers refuse this combination, and it suggests the server would echo any origin.',
  corsAny: 'Any site may read these responses. Fine for public data, not for anything private.',
  corsNull:
    '“null” is the origin of sandboxed frames and local files, which anyone can produce. Do not allow it.',
});
