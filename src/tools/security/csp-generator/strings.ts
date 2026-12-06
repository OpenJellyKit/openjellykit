import { defineStrings } from '@/lib/strings';

export const s = defineStrings('security/csp-generator', {
  mode: 'Mode',
  build: 'Build a policy',
  check: 'Check a policy',
  policyToCheck: 'Policy to check',
  policyPlaceholder: "Content-Security-Policy: default-src 'self'; script-src 'self' …",
  policyHelp: 'Paste the header, its value, or a <meta> tag that sets it.',

  defaultSrc: 'Default for everything else (default-src)',
  self: "This site only ('self')",
  none: "Nothing ('none')",
  scripts: 'Scripts: this site',
  scriptsNonce: "Scripts: nonce and 'strict-dynamic'",
  scriptsNonceHelp:
    'The strongest setup. Your server must put a new random nonce in the header and on each script tag for every response.',
  scriptsInline: "Scripts: allow inline ('unsafe-inline')",
  scriptsEval: "Scripts: allow eval ('unsafe-eval')",
  scriptHosts: 'Scripts: other sources',
  styles: 'Styles: this site',
  stylesInline: "Styles: allow inline ('unsafe-inline')",
  styleHosts: 'Styles: other sources',
  images: 'Images: this site',
  imagesData: 'Images: allow data: URLs',
  imageHosts: 'Images: other sources',
  fonts: 'Fonts: this site',
  fontsData: 'Fonts: allow data: URLs',
  fontHosts: 'Fonts: other sources',
  connect: 'Fetch and WebSocket: this site',
  connectHosts: 'Fetch and WebSocket: other sources',
  frameHosts: 'Frames you embed (frame-src)',
  objectNone: "Block plugins (object-src 'none')",
  baseUri: 'Base URL (base-uri)',
  formAction: 'Form targets (form-action)',
  frameAncestors: 'Who may frame this site (frame-ancestors)',
  anyone: 'Anyone (leave out)',
  leaveOut: 'Leave out',
  upgrade: 'Upgrade http: requests to https:',
  reportUri: 'Send violation reports to (optional)',
  hostsPlaceholder: 'https://cdn.example.com *.example.org',
  reportPlaceholder: 'https://example.com/csp-reports',

  formTitle: 'Policy',
  resultTitle: 'Result',
  header: 'HTTP header',
  meta: 'HTML <meta> tag',
  metaNote:
    'A <meta> tag cannot carry frame-ancestors, report-uri or sandbox, so they are left out of it. Send the policy as a header where you can.',
  nginx: 'nginx',
  apache: 'Apache',
  nonceNote:
    'Replace {nonce} with a fresh random value, at least 128 bits in Base64, on every response, and add nonce="…" with the same value to each script tag.',
  directives: 'Directives',
  directive: 'Directive',
  sources: 'Sources',
  noSources: '(no value)',

  noIssues: 'No problems found in this policy.',
  summary: (high: number, medium: number, low: number) =>
    `${high} high, ${medium} medium and ${low} low severity findings.`,
  high: 'High',
  medium: 'Medium',
  low: 'Low',
  info: 'Note',
  finding: (severity: string, text: string) => `${severity}: ${text}`,

  emptyPolicy: 'Paste a Content-Security-Policy to check.',
  badSource: (token: string) =>
    `“${token}” cannot be a source: semicolons, commas and quotes would break the header.`,

  noScriptPolicy:
    'There is no script-src or default-src, so scripts may load from anywhere and inline scripts run.',
  unsafeInline: (directive: string) =>
    `${directive} allows 'unsafe-inline' with no nonce or hash, so an injected <script> runs. This undoes most of what CSP protects against.`,
  unsafeInlineIgnored: (directive: string) =>
    `${directive} lists 'unsafe-inline' alongside a nonce or hash. Current browsers ignore it; it only serves very old ones.`,
  unsafeEval: (directive: string) =>
    `${directive} allows 'unsafe-eval', so strings can be run as code with eval() and similar.`,
  unsafeHashes: (directive: string) =>
    `${directive} allows 'unsafe-hashes', which lets matching inline event handlers run.`,
  wildcard: (directive: string, source: string) =>
    `${directive} allows ${source}, which means scripts from almost any site.`,
  dataScripts: (directive: string, source: string) =>
    `${directive} allows ${source} URLs, from which an attacker can supply script directly.`,
  ignoredByStrictDynamic: (directive: string) =>
    `${directive} uses 'strict-dynamic', so browsers that support it ignore its host and scheme sources; they are kept for older ones.`,
  strictDynamicAlone: (directive: string) =>
    `${directive} uses 'strict-dynamic' without a nonce or hash, which blocks every script in current browsers.`,
  bypassHost: (directive: string, host: string) =>
    `${directive} trusts ${host}, which serves code (old libraries, JSONP endpoints) that is known to be usable to get around CSP.`,
  insecureSource: (directive: string, source: string) =>
    `${directive} allows ${source} over plain http, which anyone on the network path can tamper with.`,
  shortNonce: (directive: string) =>
    `${directive} has a nonce under 16 characters. Use at least 128 bits of randomness, new for each response.`,
  objectSrc:
    "Plugins are not blocked. Add object-src 'none'; without it, <object> and <embed> fall back to default-src or to anything.",
  baseUriMissing:
    "There is no base-uri, so an injected <base> tag can redirect the page's relative script URLs. Add base-uri 'self' or 'none'.",
  frameAncestorsMissing:
    "There is no frame-ancestors, so any site can frame this page (clickjacking) unless X-Frame-Options says otherwise. Add frame-ancestors 'none' or 'self'.",
  formActionMissing:
    'There is no form-action, so an injected form can send what people type to another site.',
  defaultSrcMissing:
    'There is no default-src, so every kind of resource without its own directive may load from anywhere.',
  styleInline: (directive: string) =>
    `${directive} allows 'unsafe-inline' styles. Lower risk than scripts, but injected CSS can still leak data.`,
  unquotedKeyword: (directive: string, word: string) =>
    `${directive} contains ${word} without single quotes, which browsers read as a host name. Write '${word}'.`,
  unknownDirective: (name: string) =>
    `${name} is not a CSP directive, so browsers ignore it. Check the spelling.`,
  duplicateDirective: (name: string) =>
    `${name} appears more than once. Browsers use only the first one and ignore the rest.`,
  deprecated: (name: string, instead: string) => `${name} is deprecated. ${instead}`,
  reportUriInstead: 'Browsers still honour it; add report-to alongside it for newer ones.',
  mixedContentInstead: 'Browsers now block mixed content anyway; use upgrade-insecure-requests.',
  removedDirective: 'Browsers no longer support it, so it does nothing.',
  noneWithOthers: (directive: string) =>
    `${directive} combines 'none' with other sources; 'none' is ignored and the others apply.`,
  reportOnly: 'This is a report-only policy: browsers report violations but block nothing.',
  severalPolicies:
    'Several policies are joined with commas. Each one is enforced on its own; only the first is checked here.',
});
