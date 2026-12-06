/*
 * Reads a link as text and lists the warning signs in how it is written.
 * Nothing here opens, resolves or requests the link: the address is parsed
 * with the browser's URL parser (plain ASCII hosts by the URL standard's rules,
 * here, where engines differ), and everything else is string work.
 *
 * Every list below is short, hand-written and generic on purpose. There is no
 * public suffix list and no list of brands; the copy says what that means.
 */
import { classifyIpv4, ipv4KindLabel, parseIpv4 } from '@/engines/ip-address';
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import { code } from '@/lib/strings';
import type { Readout, ReadoutRow, ReadoutSection, Tone } from '@/lib/readout';
import { s } from './strings';

export type Severity = 'high' | 'medium' | 'low' | 'info';

export type FindingId =
  | 'bidi'
  | 'invisible'
  | 'control'
  | 'breaks'
  | 'noScheme'
  | 'scriptScheme'
  | 'dataScheme'
  | 'fileScheme'
  | 'otherScheme'
  | 'plainHttp'
  | 'userinfo'
  | 'ipHost'
  | 'ipDisguised'
  | 'ipv6Host'
  | 'zoneId'
  | 'percentHost'
  | 'punycode'
  | 'badPunycode'
  | 'lookalike'
  | 'mixedScripts'
  | 'domainInSubdomain'
  | 'domainInPath'
  | 'manySubdomains'
  | 'port'
  | 'shortener'
  | 'shortLink'
  | 'words'
  | 'executable'
  | 'long';

export type Finding = { id: FindingId; severity: Severity; title: string; detail: string };

export type UrlAnalysis = {
  /** The text as pasted, without surrounding whitespace. */
  input: string;
  scheme: string;
  /** The host as the browser would send it (international names in xn-- form). */
  host: string | null;
  /** The host with xn-- labels decoded, when that differs. */
  hostUnicode: string | null;
  /** The registrable name, estimated from the last labels. */
  site: string | null;
  subdomains: string[];
  port: string;
  /** Path, query and fragment. */
  rest: string;
  findings: Finding[];
};

const SEVERITY_ORDER: Record<Severity, number> = { high: 0, medium: 1, low: 2, info: 3 };

/** Schemes whose links have a host this tool can examine. */
const WEB_SCHEMES = new Set(['http', 'https', 'ws', 'wss', 'ftp']);
const UNENCRYPTED = new Set(['http', 'ws', 'ftp']);
const SCRIPT_SCHEMES = new Set(['javascript', 'vbscript']);

/** Top-level names common enough that "name.<tld>" inside a link reads as an address. */
const COMMON_TLDS = new Set([
  'com',
  'net',
  'org',
  'info',
  'biz',
  'io',
  'co',
  'gov',
  'edu',
  'app',
  'us',
  'uk',
  'de',
  'fr',
  'ru',
  'cn',
  'jp',
  'br',
  'au',
  'ca',
]);

/** Generic top-level names: "name.com" as a subdomain reads as another site's address. */
const GENERIC_TLDS = new Set(['com', 'net', 'org', 'info', 'biz', 'gov', 'edu']);

/** Second-level names under which registrations happen (co.uk, com.au…). */
const SECOND_LEVEL = new Set(['co', 'com', 'net', 'org', 'gov', 'edu', 'ac', 'or', 'ne', 'go']);

/** A few widely used link-shortening hosts. Deliberately short; the shape check below covers more. */
const SHORTENERS = new Set([
  'bit.ly',
  'tinyurl.com',
  'is.gd',
  'v.gd',
  'ow.ly',
  'buff.ly',
  'cutt.ly',
  'rb.gy',
  't.ly',
  'tiny.cc',
  'shorturl.at',
  'rebrand.ly',
  'goo.gl',
  't.co',
]);

/** Words that imitation addresses lean on to look official. */
const TRUST_WORDS = [
  'login',
  'signin',
  'verify',
  'verification',
  'secure',
  'account',
  'update',
  'confirm',
  'password',
  'wallet',
  'banking',
  'support',
  'recover',
  'unlock',
  'billing',
];

const EXECUTABLE = /\.(exe|scr|msi|bat|cmd|vbs|vbe|jse?|wsf|hta|jar|apk|ps1|dmg|pkg|iso|lnk|cpl)$/i;

const LONG_LINK = 200;
const SHOWN_CHARACTERS = 300;
const SHOWN_IN_SENTENCE = 80;

type CharacterKind = 'bidi' | 'invisible' | 'control' | 'break' | null;

/** What kind of character, if any, should not be in a link as people see it. */
function characterKind(code: number): CharacterKind {
  if (code === 0x09 || code === 0x0a || code === 0x0d) return 'break';
  if (code < 0x20 || (code >= 0x7f && code <= 0x9f)) return 'control';
  if (
    code === 0x061c ||
    code === 0x200e ||
    code === 0x200f ||
    (code >= 0x202a && code <= 0x202e) ||
    (code >= 0x2066 && code <= 0x2069)
  ) {
    return 'bidi';
  }
  if (
    code === 0x00ad ||
    code === 0x034f ||
    code === 0x115f ||
    code === 0x1160 ||
    code === 0x17b4 ||
    code === 0x17b5 ||
    code === 0x180e ||
    (code >= 0x200b && code <= 0x200d) ||
    (code >= 0x2060 && code <= 0x2064) ||
    code === 0x3164 ||
    code === 0xfeff ||
    code === 0xffa0
  ) {
    return 'invisible';
  }
  return null;
}

const hex = (code: number) => code.toString(16).toUpperCase().padStart(4, '0');

/**
 * The text with hidden characters written out as ⟨U+…⟩, cut to `max` code
 * points so a 100,000-character paste stays readable.
 */
export function visible(text: string, max = SHOWN_CHARACTERS): string {
  let out = '';
  let count = 0;
  for (const char of text) {
    if (count === max) return s.shortened(out, formatNumber([...text].length, 0));
    const code = char.codePointAt(0) ?? 0;
    out += characterKind(code) ? s.escape(hex(code)) : char;
    count += 1;
  }
  return out;
}

/** Removes leading and trailing spaces and C0 controls, as the URL parser does. */
function trimControls(text: string): string {
  let start = 0;
  let end = text.length;
  while (start < end && text.charCodeAt(start) <= 0x20) start += 1;
  while (end > start && text.charCodeAt(end - 1) <= 0x20) end -= 1;
  return text.slice(start, end);
}

/** The registrable name from the labels: the last two, or three under a second-level name. */
export function estimateSite(labels: readonly string[]): number {
  const count = labels.length;
  if (count <= 2) return 0;
  const last = labels[count - 1] ?? '';
  const second = labels[count - 2] ?? '';
  const take = last.length === 2 && SECOND_LEVEL.has(second) ? 3 : 2;
  return Math.max(0, count - take);
}

type Script =
  | 'latin'
  | 'cyrillic'
  | 'greek'
  | 'armenian'
  | 'georgian'
  | 'hebrew'
  | 'arabic'
  | 'devanagari'
  | 'bengali'
  | 'tamil'
  | 'thai'
  | 'han'
  | 'hiragana'
  | 'katakana'
  | 'hangul'
  | 'cherokee'
  | 'ethiopic'
  | 'other';

const SCRIPTS: [Script, RegExp, string][] = [
  ['latin', /\p{Script=Latin}/u, s.scriptLatin],
  ['cyrillic', /\p{Script=Cyrillic}/u, s.scriptCyrillic],
  ['greek', /\p{Script=Greek}/u, s.scriptGreek],
  ['armenian', /\p{Script=Armenian}/u, s.scriptArmenian],
  ['georgian', /\p{Script=Georgian}/u, s.scriptGeorgian],
  ['hebrew', /\p{Script=Hebrew}/u, s.scriptHebrew],
  ['arabic', /\p{Script=Arabic}/u, s.scriptArabic],
  ['devanagari', /\p{Script=Devanagari}/u, s.scriptDevanagari],
  ['bengali', /\p{Script=Bengali}/u, s.scriptBengali],
  ['tamil', /\p{Script=Tamil}/u, s.scriptTamil],
  ['thai', /\p{Script=Thai}/u, s.scriptThai],
  ['han', /\p{Script=Han}/u, s.scriptHan],
  ['hiragana', /\p{Script=Hiragana}/u, s.scriptHiragana],
  ['katakana', /\p{Script=Katakana}/u, s.scriptKatakana],
  ['hangul', /\p{Script=Hangul}/u, s.scriptHangul],
  ['cherokee', /\p{Script=Cherokee}/u, s.scriptCherokee],
  ['ethiopic', /\p{Script=Ethiopic}/u, s.scriptEthiopic],
];

const LETTER = /\p{L}/u;

function scriptOf(char: string): Script | null {
  if (!LETTER.test(char)) return null;
  for (const [script, pattern] of SCRIPTS) if (pattern.test(char)) return script;
  return 'other';
}

function scriptName(script: Script): string {
  return SCRIPTS.find(([id]) => id === script)?.[2] ?? s.scriptOther;
}

/** Script mixtures that real names use: Japanese, Korean and Chinese with Latin. */
const ALLOWED_MIXES: ReadonlySet<Script>[] = [
  new Set(['latin', 'han', 'hiragana', 'katakana']),
  new Set(['latin', 'han', 'hangul']),
];

/** The scripts of a label's letters, when they mix in a way real names do not. */
export function mixedScripts(label: string): Script[] | null {
  const found = new Set<Script>();
  for (const char of label) {
    const script = scriptOf(char);
    if (script) found.add(script);
  }
  if (found.size < 2) return null;
  if (ALLOWED_MIXES.some((allowed) => [...found].every((script) => allowed.has(script)))) {
    return null;
  }
  return [...found];
}

/**
 * Letters from other alphabets that are drawn like Latin ones. A short,
 * hand-written selection of the most convincing; accents are handled apart.
 */
const LOOKALIKES: Readonly<Record<string, string>> = {
  // Cyrillic
  а: 'a',
  с: 'c',
  ԁ: 'd',
  е: 'e',
  һ: 'h',
  і: 'i',
  ј: 'j',
  ӏ: 'l',
  о: 'o',
  р: 'p',
  ԛ: 'q',
  ѕ: 's',
  ԝ: 'w',
  х: 'x',
  у: 'y',
  ү: 'y',
  // Greek
  α: 'a',
  ι: 'i',
  κ: 'k',
  ν: 'v',
  ο: 'o',
  ρ: 'p',
  τ: 't',
  υ: 'u',
  χ: 'x',
  ϲ: 'c',
  ϳ: 'j',
  // Armenian
  օ: 'o',
  ս: 'u',
  ո: 'n',
  հ: 'h',
  զ: 'q',
  ց: 'g',
  // Latin letters that pass for others
  ı: 'i',
  ɩ: 'i',
  ɑ: 'a',
  ɡ: 'g',
};

const COMBINING = /\p{M}/gu;
const PLAIN_LABEL = /^[a-z0-9-]+$/;

/**
 * How a label reads to the eye, and which of its letters are not what they
 * seem, when every letter can pass for plain a to z.
 */
export function lookalike(label: string): { reads: string; letters: string[] } | null {
  if (PLAIN_LABEL.test(label)) return null;
  let reads = '';
  let borrowed = false;
  const letters: string[] = [];
  for (const char of label) {
    const mapped = Object.hasOwn(LOOKALIKES, char) ? LOOKALIKES[char] : undefined;
    if (mapped) borrowed = true;
    const plain = (mapped ?? char).normalize('NFD').replace(COMBINING, '');
    if (plain !== char && !letters.includes(char)) letters.push(char);
    reads += plain;
  }
  // Accents alone are ordinary spelling in many languages; a borrowed letter is not.
  return borrowed && PLAIN_LABEL.test(reads) ? { reads, letters } : null;
}

function describeLetter(char: string): string {
  const code = char.codePointAt(0) ?? 0;
  return s.lookalikeLetter(char, hex(code), scriptName(scriptOf(char) ?? 'other'));
}

function joinScripts(scripts: Script[]): string {
  const names = scripts.map(scriptName);
  const last = names.pop() ?? '';
  return names.length === 0 ? last : s.scriptsJoin(names.join(s.listJoin), last);
}

type PunycodeLib = { decode(input: string): string; toUnicode(input: string): string };

const loadPunycode = async (): Promise<PunycodeLib> =>
  (await import('punycode/punycode.js')).default;

/** Where the authority (user, host, port) of a hierarchical link starts and ends. */
function authorityRange(text: string, schemeLength: number): [number, number] {
  let start = schemeLength + 1;
  while (start < text.length && (text[start] === '/' || text[start] === '\\')) start += 1;
  let end = start;
  while (end < text.length && !'/\\?#'.includes(text[end] ?? '')) end += 1;
  return [start, end];
}

/** How a dotted-decimal address was disguised in the host as written, if it was. */
function ipv4Form(written: string, address: string): string | null {
  const raw = written.toLowerCase().replace(/\.$/, '');
  if (raw === address) return null;
  const parts = raw.split('.');
  if (parts.some((part) => part.startsWith('0x'))) return s.formHex;
  if (parts.length === 1) return s.formInteger;
  if (parts.some((part) => part.length > 1 && part.startsWith('0'))) return s.formOctal;
  if (parts.length < 4) return s.formShort;
  return null;
}

/** Percent-decodes as the URL standard does: each valid %XX is a byte, the rest is left as it is. */
function percentDecode(text: string): string {
  if (!text.includes('%')) return text;
  const raw = new TextEncoder().encode(text);
  const bytes: number[] = [];
  for (let index = 0; index < raw.length; index += 1) {
    const pair = String.fromCharCode(raw[index + 1] ?? 0, raw[index + 2] ?? 0);
    if (raw[index] === 0x25 && /^[0-9a-f]{2}$/i.test(pair)) {
      bytes.push(Number.parseInt(pair, 16));
      index += 2;
    } else {
      bytes.push(raw[index] ?? 0);
    }
  }
  return new TextDecoder().decode(new Uint8Array(bytes));
}

/** One part of a numeric host, as the URL standard reads it: decimal, 0x hexadecimal or 0 octal. */
function ipv4Number(part: string): number | null {
  if (!part) return null;
  let digits = part;
  let pattern = /^[0-9]+$/;
  let radix = 10;
  if (/^0x/i.test(part)) {
    digits = part.slice(2);
    pattern = /^[0-9a-f]+$/i;
    radix = 16;
  } else if (part.length > 1 && part.startsWith('0')) {
    digits = part.slice(1);
    pattern = /^[0-7]+$/;
    radix = 8;
  }
  if (!digits) return 0;
  return pattern.test(digits) ? Number.parseInt(digits, radix) : null;
}

/**
 * A plain ASCII host as the URL standard reads it, decided here rather than by
 * the engine: engines disagree on broken xn-- labels (one refuses the whole
 * link) and on an empty "0x" part. Null for hosts left to the engine; throws
 * when a host that ends in a number is not a valid address.
 */
function readAsciiHost(written: string): string | null {
  if (written.startsWith('[')) return null;
  // Brackets belong only around an IPv6 address; the other forbidden host characters cannot
  // reach this point (the authority is split on them) or are refused before it.
  if (/[[\]]/.test(written)) throw new ToolError(s.notALink, { detail: s.notALinkDetail });
  if (written.includes('%') || /[^\x21-\x7e]/.test(written)) return null;
  const host = written.toLowerCase();
  const parts = host.split('.');
  if (parts.length > 1 && parts.at(-1) === '') parts.pop();
  const last = parts.at(-1) ?? '';
  if (!/^[0-9]+$/.test(last) && !/^0x[0-9a-f]*$/.test(last)) return host;
  const numbers = parts.length > 4 ? [null] : parts.map(ipv4Number);
  const valid = numbers.filter((value): value is number => value !== null);
  if (valid.length !== numbers.length || valid.slice(0, -1).some((value) => value > 255)) {
    throw new ToolError(s.notALink, { detail: s.notALinkDetail });
  }
  let address = valid.at(-1) ?? 0;
  if (address >= 256 ** (5 - valid.length)) {
    throw new ToolError(s.notALink, { detail: s.notALinkDetail });
  }
  valid.slice(0, -1).forEach((value, index) => (address += value * 256 ** (3 - index)));
  return [24, 16, 8, 0].map((shift) => Math.floor(address / 2 ** shift) % 256).join('.');
}

/** What a host may not contain (spaces of any kind among them); some engines quietly encode these. */
const FORBIDDEN_IN_HOST = /[\s<>^|"`{}\\]/;

function safeDecode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** Domain-shaped tokens in a path or query: `name.com`, `www.name.co.uk`. */
const DOMAIN_TOKEN = /^(?:[a-z0-9-]{1,63}\.){1,8}([a-z]{2,6})$/;

function domainInRest(rest: string, site: string | null): string | null {
  const decoded = safeDecode(rest).toLowerCase();
  for (const token of decoded.split(/[/\\?&=#;,:@\s]+/)) {
    if (token.length > 253) continue;
    const match = DOMAIN_TOKEN.exec(token);
    if (!match || !COMMON_TLDS.has(match[1] ?? '')) continue;
    const labels = token.split('.');
    const tokenSite = labels.slice(estimateSite(labels)).join('.');
    if (tokenSite !== site) return token;
  }
  return null;
}

class Findings {
  readonly list: Finding[] = [];
  add(id: FindingId, severity: Severity, title: string, detail: string) {
    this.list.push({ id, severity, title, detail });
  }
}

function checkCharacters(text: string, findings: Findings): void {
  const counts = { bidi: 0, invisible: 0, control: 0, break: 0 };
  for (const char of text) {
    const kind = characterKind(char.codePointAt(0) ?? 0);
    if (kind) counts[kind] += 1;
  }
  if (counts.bidi) findings.add('bidi', 'high', s.bidiTitle, s.bidiDetail(counts.bidi));
  if (counts.control) {
    findings.add('control', 'high', s.controlTitle, s.controlDetail(counts.control));
  }
  if (counts.invisible) {
    findings.add('invisible', 'medium', s.invisibleTitle, s.invisibleDetail(counts.invisible));
  }
  if (counts.break) findings.add('breaks', 'medium', s.breaksTitle, s.breaksDetail);
}

/** Removes what no address may contain, for a second attempt at reading it. */
function withoutHidden(text: string): string {
  let out = '';
  for (const char of text) if (!characterKind(char.codePointAt(0) ?? 0)) out += char;
  return out;
}

const SCHEME = /^([a-zA-Z][a-zA-Z0-9+.-]*):/;

/** Any valid host; only stands in while the rest of the link is read. */
const HOST_STAND_IN = code`host.invalid`;

/**
 * Examines a link. Throws a ToolError when the text cannot be read as one.
 */
export async function analyzeUrl(text: string): Promise<UrlAnalysis> {
  const input = trimControls(text);
  if (!input) throw new ToolError(s.enterALink);
  const findings = new Findings();
  checkCharacters(input, findings);

  // Browsers drop tabs and line breaks anywhere in a link before reading it.
  let prepared = input.replace(/[\t\n\r]/g, '');
  const schemeMatch = SCHEME.exec(prepared);
  let scheme = '';
  if (schemeMatch) {
    const candidate = (schemeMatch[1] ?? '').toLowerCase();
    const after = prepared.slice(schemeMatch[0].length);
    // "example.com:8080" and "localhost:3000" are hosts with ports, not schemes.
    if (!candidate.includes('.') && !/^\d/.test(after)) scheme = candidate;
  }
  if (!scheme) {
    prepared = prepared.startsWith('//') ? code`https:${prepared}` : code`https://${prepared}`;
    scheme = 'https';
    findings.add('noScheme', 'info', s.noSchemeTitle, s.noSchemeDetail);
  }

  const base: UrlAnalysis = {
    input,
    scheme,
    host: null,
    hostUnicode: null,
    site: null,
    subdomains: [],
    port: '',
    rest: '',
    findings: [],
  };
  const finish = (analysis: UrlAnalysis): UrlAnalysis => {
    if ([...input].length > LONG_LINK) {
      findings.add('long', 'low', s.longTitle, s.longDetail(formatNumber([...input].length, 0)));
    }
    const sorted = findings.list
      .map((finding, index) => ({ finding, index }))
      .sort(
        (a, b) =>
          SEVERITY_ORDER[a.finding.severity] - SEVERITY_ORDER[b.finding.severity] ||
          a.index - b.index,
      )
      .map(({ finding }) => finding);
    return { ...analysis, findings: sorted };
  };

  if (SCRIPT_SCHEMES.has(scheme)) {
    findings.add('scriptScheme', 'high', s.scriptSchemeTitle, s.scriptSchemeDetail(scheme));
    return finish(base);
  }
  if (scheme === 'data') {
    findings.add('dataScheme', 'high', s.dataSchemeTitle, s.dataSchemeDetail);
    return finish(base);
  }
  if (scheme === 'file') {
    findings.add('fileScheme', 'medium', s.fileSchemeTitle, s.fileSchemeDetail);
    return finish(base);
  }
  if (!WEB_SCHEMES.has(scheme)) {
    findings.add('otherScheme', 'info', s.otherSchemeTitle, s.otherSchemeDetail(scheme));
    return finish(base);
  }
  if (UNENCRYPTED.has(scheme))
    findings.add('plainHttp', 'medium', s.plainHttpTitle, s.plainHttpDetail);

  // Read as a browser would; if hidden characters stop that, read it without them.
  let source = prepared;
  let url = parse(source);
  if (!url) {
    source = withoutHidden(prepared);
    url = parse(source);
  }

  let [start, end] = authorityRange(source, scheme.length);
  let authority = source.slice(start, end);
  const at = authority.lastIndexOf('@');
  let hostPort = authority.slice(at + 1);
  const hostStart = start + at + 1;

  // An IPv6 zone id ("%eth0") is refused by browsers; read the address without it.
  if (hostPort.startsWith('[')) {
    const percent = hostPort.indexOf('%');
    const close = hostPort.indexOf(']');
    if (percent > 0 && close > percent) {
      findings.add('zoneId', 'medium', s.zoneIdTitle, s.zoneIdDetail);
      source = source.slice(0, hostStart + percent) + source.slice(hostStart + close);
      url = parse(source);
      [start, end] = authorityRange(source, scheme.length);
      authority = source.slice(start, end);
      hostPort = authority.slice(at + 1);
    }
  }
  let writtenHost = hostPort;
  if (hostPort.startsWith('[')) {
    const close = hostPort.indexOf(']');
    writtenHost = close >= 0 ? hostPort.slice(0, close + 1) : hostPort;
  } else {
    const colon = hostPort.indexOf(':');
    if (colon >= 0) writtenHost = hostPort.slice(0, colon);
  }
  // Refuse what no host may hold, also when percent-encoded, so every browser gives the same
  // answer. Characters browsers drop from a host are left aside; they are reported above.
  if (
    !writtenHost ||
    FORBIDDEN_IN_HOST.test(withoutHidden(writtenHost)) ||
    FORBIDDEN_IN_HOST.test(withoutHidden(percentDecode(writtenHost)))
  ) {
    throw new ToolError(s.notALink, { detail: s.notALinkDetail });
  }
  const ownHost = readAsciiHost(writtenHost);
  if (ownHost !== null) {
    // The rest of the link is read with a stand-in host, so the engine's view of the host cannot matter.
    url = parse(
      source.slice(0, hostStart) + HOST_STAND_IN + source.slice(hostStart + writtenHost.length),
    );
  }
  if (!url) throw new ToolError(s.notALink, { detail: s.notALinkDetail });

  // A domain never holds %; an engine that escapes a character such as * leaves one.
  const host = ownHost ?? percentDecode(url.hostname);
  const rest = url.pathname + url.search + url.hash;
  const analysis: UrlAnalysis = { ...base, host, port: url.port, rest };

  if (url.username || url.password) {
    const before = visible(safeDecode(authority.slice(0, at)), SHOWN_IN_SENTENCE);
    findings.add('userinfo', 'high', s.userinfoTitle, s.userinfoDetail(before, host));
  }
  if (url.port) findings.add('port', 'medium', s.portTitle, s.portDetail(url.port));

  if (host.startsWith('[')) {
    findings.add('ipv6Host', 'medium', s.ipv6HostTitle, s.ipv6HostDetail(host));
    return finish(analysis);
  }

  if (writtenHost.includes('%')) {
    findings.add(
      'percentHost',
      'high',
      s.percentHostTitle,
      s.percentHostDetail(visible(writtenHost, SHOWN_IN_SENTENCE), host),
    );
  }

  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) {
    const form = writtenHost.includes('%') ? null : ipv4Form(writtenHost, host);
    if (form) {
      findings.add(
        'ipDisguised',
        'high',
        s.ipDisguisedTitle,
        s.ipDisguisedDetail(visible(writtenHost, SHOWN_IN_SENTENCE), form, host),
      );
    } else {
      let detail = s.ipHostDetail(host);
      try {
        const { kind } = classifyIpv4(parseIpv4(host));
        if (kind !== 'public') detail = s.ipHostKind(host, ipv4KindLabel(kind));
      } catch {
        // Not strictly dotted decimal after all; the plain sentence is still right.
      }
      findings.add('ipHost', 'medium', s.ipHostTitle, detail);
    }
    return finish(analysis);
  }

  const labels = host.replace(/\.$/, '').split('.');
  const punycode = labels.some((label) => label.startsWith('xn--')) ? await loadPunycode() : null;
  const decodedLabels = labels.map((label) => {
    if (!punycode || !label.startsWith('xn--')) return label;
    try {
      const decoded = punycode.decode(label.slice(4));
      // An encoded label must decode to something that needed encoding.
      // …in the one form a registry issues: composed (NFC) and lower case, except Cherokee,
      // which a name keeps in capitals (U+13A0–U+13F5); its lower case is mapped to them.
      const cased = decoded.replace(/[\u13a0-\u13f5]/g, '');
      if (
        /^[\x20-\x7e]*$/.test(decoded) ||
        decoded !== decoded.normalize('NFC') ||
        cased !== cased.toLowerCase() ||
        /[\u13f8-\u13fd\uab70-\uabbf]/.test(decoded)
      ) {
        throw new RangeError('not an international label');
      }
      findings.add(
        'punycode',
        'medium',
        s.punycodeTitle,
        s.punycodeDetail(label, visible(decoded)),
      );
      return decoded;
    } catch {
      findings.add('badPunycode', 'high', s.badPunycodeTitle, s.badPunycodeDetail(label));
      return label;
    }
  });

  for (const label of decodedLabels) {
    const looks = lookalike(label);
    if (looks) {
      findings.add(
        'lookalike',
        'high',
        s.lookalikeTitle,
        s.lookalikeDetail(label, looks.reads, looks.letters.map(describeLetter).join(s.listJoin)),
      );
      continue;
    }
    const scripts = mixedScripts(label);
    if (scripts) {
      findings.add(
        'mixedScripts',
        'high',
        s.mixedScriptsTitle,
        s.mixedScriptsDetail(label, joinScripts(scripts)),
      );
    }
  }

  const siteStart = estimateSite(labels);
  const site = labels.slice(siteStart).join('.');
  const subdomains = labels.slice(0, siteStart);
  const hostUnicode = decodedLabels.join('.');
  analysis.site = decodedLabels.slice(siteStart).join('.');
  analysis.subdomains = decodedLabels.slice(0, siteStart);
  analysis.hostUnicode = hostUnicode === host.replace(/\.$/, '') ? null : hostUnicode;

  for (let index = 0; index + 1 < subdomains.length; index += 1) {
    if (GENERIC_TLDS.has(subdomains[index + 1] ?? '') && subdomains[index] !== 'www') {
      const shown = `${subdomains[index] ?? ''}.${subdomains[index + 1] ?? ''}`;
      findings.add(
        'domainInSubdomain',
        'high',
        s.domainInSubdomainTitle,
        s.domainInSubdomainDetail(shown, analysis.site),
      );
      break;
    }
  }

  const depth = subdomains.length - (subdomains[0] === 'www' ? 1 : 0);
  if (depth >= 3) {
    findings.add(
      'manySubdomains',
      'medium',
      s.manySubdomainsTitle,
      s.manySubdomainsDetail(depth, analysis.site),
    );
  }

  const inRest = domainInRest(rest, site);
  if (inRest) {
    findings.add(
      'domainInPath',
      'medium',
      s.domainInPathTitle,
      s.domainInPathDetail(visible(inRest, SHOWN_IN_SENTENCE)),
    );
  }

  if (SHORTENERS.has(site) || SHORTENERS.has(host)) {
    findings.add('shortener', 'medium', s.shortenerTitle, s.shortenerDetail(site));
  } else if (
    subdomains.length === 0 &&
    site.length <= 6 &&
    /^\/[A-Za-z0-9_-]{4,12}\/?$/.test(url.pathname) &&
    !url.search
  ) {
    findings.add('shortLink', 'low', s.shortLinkTitle, s.shortLinkDetail);
  }

  const lowerHost = hostUnicode.toLowerCase();
  const words = TRUST_WORDS.filter((word) => lowerHost.includes(word)).slice(0, 4);
  if (words.length > 0) {
    findings.add('words', 'low', s.wordsTitle, s.wordsDetail(words.map(s.quoted).join(s.listJoin)));
  }

  const lastSegment = safeDecode(url.pathname.split('/').pop() ?? '');
  if (EXECUTABLE.test(lastSegment)) {
    findings.add(
      'executable',
      'medium',
      s.executableTitle,
      s.executableDetail(visible(lastSegment, SHOWN_IN_SENTENCE)),
    );
  }

  return finish(analysis);
}

function parse(text: string): URL | null {
  try {
    return new URL(text);
  } catch {
    return null;
  }
}

const TONES: Record<Severity, Tone> = {
  high: 'danger',
  medium: 'warn',
  low: 'info',
  info: 'neutral',
};
const SEVERITY_WORDS: Record<Severity, string> = {
  high: s.high,
  medium: s.medium,
  low: s.low,
  info: s.info,
};

export function analysisReadout(analysis: UrlAnalysis): Readout {
  const signs = analysis.findings.filter((finding) => finding.severity !== 'info');
  const high = signs.filter((finding) => finding.severity === 'high').length;
  const medium = signs.filter((finding) => finding.severity === 'medium').length;
  const summary: Readout['summary'] =
    signs.length === 0
      ? { tone: 'info', text: analysis.findings.length > 0 ? s.onlyNotes : s.noSigns }
      : {
          tone: high > 0 ? 'danger' : medium > 0 ? 'warn' : 'info',
          text: s.signsFound(signs.length, high),
        };

  const sections: ReadoutSection[] = [];
  if (analysis.findings.length > 0) {
    sections.push({
      kind: 'rows',
      title: s.findingsTitle,
      rows: analysis.findings.map((finding): ReadoutRow => ({
        label: finding.title,
        value: SEVERITY_WORDS[finding.severity],
        tone: TONES[finding.severity],
        hint: finding.detail,
      })),
    });
  }

  const rows: ReadoutRow[] = [
    { label: s.address, value: visible(analysis.input), mono: true },
    { label: s.scheme, value: analysis.scheme, mono: true },
  ];
  if (analysis.host !== null) {
    rows.push({ label: s.host, value: visible(analysis.host), mono: true });
    if (analysis.hostUnicode) {
      rows.push({ label: s.hostUnicode, value: visible(analysis.hostUnicode), mono: true });
    }
    if (analysis.site) {
      rows.push({
        label: s.registrable,
        value: visible(analysis.site),
        mono: true,
        hint: s.registrableHint,
      });
      rows.push({
        label: s.subdomains,
        value: analysis.subdomains.length ? visible(analysis.subdomains.join('.')) : s.noSubdomains,
        mono: analysis.subdomains.length > 0,
      });
    }
    if (analysis.port) rows.push({ label: s.port, value: analysis.port, mono: true });
    if (analysis.rest && analysis.rest !== '/') {
      rows.push({ label: s.path, value: visible(analysis.rest), mono: true });
    }
  }
  sections.push({ kind: 'rows', title: s.linkTitle, rows });
  sections.push({ kind: 'note', tone: 'warn', text: s.caveat });
  return { summary, sections };
}
