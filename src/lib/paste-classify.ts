/**
 * Says what a piece of pasted text is: a token, a link, JSON, a colour, a
 * timestamp. Pure and synchronous. Every rule that matches is returned with
 * how sure it is, the surest first, so a caller can offer the best tool and
 * still list the rest. Nothing here keeps the text.
 */
import { voteDelimiter } from './file-detect';
import type { TextSignal } from './file-kinds';

export type TextMatch = {
  signal: TextSignal;
  /** 0 to 1. Above 0.8 the format is unmistakable; around 0.5 it merely fits. */
  confidence: number;
};

/** Longest text the rules look at. Anything longer is judged by its start. */
const MAX_CLASSIFY_CHARS = 200_000;

function parsesAsJson(text: string): boolean {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

function decodeBase64(text: string): string | null {
  const standard = text.replace(/-/g, '+').replace(/_/g, '/');
  const padded = standard + '='.repeat((4 - (standard.length % 4)) % 4);
  try {
    return atob(padded);
  } catch {
    return null;
  }
}

function isJwt(text: string): boolean {
  const parts = text.split('.');
  if (parts.length !== 3 || !/^[\w-]+\.[\w-]+\.[\w-]*$/.test(text)) return false;
  const header = decodeBase64(parts[0] ?? '');
  if (!header) return false;
  try {
    const parsed: unknown = JSON.parse(header);
    return typeof parsed === 'object' && parsed !== null && 'alg' in parsed;
  } catch {
    return false;
  }
}

function webUrl(text: string): URL | null {
  if (/\s/.test(text) || !/^https?:\/\//i.test(text)) return null;
  try {
    const url = new URL(text);
    return url.hostname.includes('.') || url.hostname === 'localhost' ? url : null;
  } catch {
    return null;
  }
}

function luhn(digits: string): boolean {
  let sum = 0;
  let double = false;
  for (let index = digits.length - 1; index >= 0; index -= 1) {
    let digit = digits.charCodeAt(index) - 48;
    if (double) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    double = !double;
  }
  return sum % 10 === 0;
}

function isIban(text: string): boolean {
  const compact = text.replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(compact)) return false;
  const moved = compact.slice(4) + compact.slice(0, 4);
  let remainder = 0;
  for (const char of moved) {
    const value = char >= 'A' ? String(char.charCodeAt(0) - 55) : char;
    for (const digit of value) remainder = (remainder * 10 + (digit.charCodeAt(0) - 48)) % 97;
  }
  return remainder === 1;
}

const VAT =
  /^(ATU\d{8}|BE[01]\d{9}|BG\d{9,10}|CY\d{8}[A-Z]|CZ\d{8,10}|DE\d{9}|DK\d{8}|EE\d{9}|EL\d{9}|ES[A-Z0-9]\d{7}[A-Z0-9]|FI\d{8}|FR[A-Z0-9]{2}\d{9}|HR\d{11}|HU\d{8}|IE\d[A-Z0-9+*]\d{5}[A-Z]{1,2}|IT\d{11}|LT(\d{9}|\d{12})|LU\d{8}|LV\d{11}|MT\d{8}|NL\d{9}B\d{2}|PL\d{10}|PT\d{9}|RO\d{2,10}|SE\d{12}|SI\d{8}|SK\d{10}|GB(\d{9}|\d{12}))$/;

const CRON_FIELD = /^(\*|\?|[\dA-Za-z]+)([-/,][\dA-Za-z*]+)*$/;
const CRON_MACRO = /^@(yearly|annually|monthly|weekly|daily|midnight|hourly|reboot)$/i;

function isCron(text: string): boolean {
  if (CRON_MACRO.test(text)) return true;
  const fields = text.split(/\s+/);
  if (fields.length < 5 || fields.length > 6 || /\n/.test(text)) return false;
  if (!fields.every((field) => CRON_FIELD.test(field) || /^\*\/\d+$/.test(field))) return false;
  // Five plain numbers are more likely a list of numbers than a schedule.
  return fields.some((field) => /[*/?]/.test(field));
}

const COLOR =
  /^(#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})|(rgb|hsl)a?\([^()]{3,60}\)|(oklch|oklab|lab|lch|hwb|color)\([^()]{3,80}\))$/i;

const HTTP_HEADER_NAMES =
  /^(content-(type|length|encoding|security-policy)|cache-control|set-cookie|strict-transport-security|server|etag|x-[\w-]+|access-control-[\w-]+|vary|location|accept(-[\w-]+)?|user-agent|host|authorization|referrer-policy|permissions-policy|date|expires|last-modified):/i;
const HEADER_LINE = /^[A-Za-z][A-Za-z0-9-]*:[ \t]?\S/;

function headerNames(text: string): string[] {
  return text
    .split(/\r?\n/)
    .filter((line) => HEADER_LINE.test(line))
    .map((line) => (line.split(':', 1)[0] ?? '').toLowerCase());
}

function looksLikeYaml(text: string): boolean {
  if (/^[[{]/.test(text)) return false;
  const lines = text.split(/\r?\n/).filter((line) => line.trim() !== '' && !/^\s*#/.test(line));
  if (lines.length < 2) return false;
  const keyed = lines.filter(
    (line) => /^\s*(- )?[\w."'-]+:(\s|$)/.test(line) || /^\s*- \S/.test(line),
  );
  const hasKey = lines.some((line) => /^\s*(- )?[\w."'-]+:(\s|$)/.test(line));
  return hasKey && keyed.length / lines.length >= 0.8;
}

function markdownScore(text: string): number {
  let score = 0;
  if (/^#{1,6} \S/m.test(text)) score += 2;
  if (/\[[^\]\n]{1,300}\]\([^)\s]{1,2000}\)/.test(text)) score += 2;
  if (/^```/m.test(text)) score += 2;
  if (/^\s*[-*+] \S/m.test(text)) score += 1;
  if (/(\*\*|__)\S[^\n]{0,300}?\1/.test(text)) score += 1;
  if (/^> \S/m.test(text)) score += 1;
  if (/^\|.+\|\s*\n\|[\s:|-]+\|/m.test(text)) score += 2;
  return score;
}

const SQL =
  /^\s*(select\b[\s\S]+\bfrom\b|insert\s+into\b|update\b[\s\S]+\bset\b|delete\s+from\b|create\s+(table|index|view|database)\b|alter\s+table\b|drop\s+(table|index|view)\b|with\s+\w+\s+as\s*\()/i;

/** Two pieces of text with a line of dashes or equals signs between them. */
function hasTwoBlocks(text: string): boolean {
  const lines = text.split(/\r?\n/);
  const divider = lines.findIndex(
    (line, index) => index > 0 && /^[ \t]*(-{3,}|={3,})[ \t]*$/.test(line),
  );
  if (divider < 0) return false;
  const filled = (part: string[]) => part.some((line) => line.trim() !== '');
  return filled(lines.slice(0, divider)) && filled(lines.slice(divider + 1));
}

function wordCount(text: string): number {
  return text.match(/[\p{L}\p{N}]+/gu)?.length ?? 0;
}

/**
 * Everything the text could be, surest first. An empty or whitespace-only
 * string matches nothing.
 */
export function classifyText(input: string): TextMatch[] {
  const text = input.slice(0, MAX_CLASSIFY_CHARS).trim();
  if (text === '') return [];
  const found: TextMatch[] = [];
  const add = (signal: TextSignal, confidence: number) => found.push({ signal, confidence });
  const oneLine = !/[\r\n]/.test(text);
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';

  if (oneLine && isJwt(text)) add('jwt', 1);

  const url = oneLine ? webUrl(text) : null;
  if (url) {
    add('url', 0.95);
    if (
      /(^|\.)github\.com$|^raw\.githubusercontent\.com$|^gist\.github\.com$/i.test(url.hostname)
    ) {
      add('githubUrl', 0.97);
    }
  }

  const opener = text[0];
  if (opener === '{' || opener === '[') {
    if (parsesAsJson(text)) add('json', 0.95);
    else if (input.length > MAX_CLASSIFY_CHARS) add('json', 0.6);
  }

  if (/^<\?xml\b/.test(text)) add('xml', 0.95);
  if (/^<!doctype html/i.test(text) || /^<html[\s>]/i.test(text)) add('html', 0.95);
  else if (
    /<(div|p|span|a|table|ul|ol|li|h[1-6]|body|head|img|section|br)(\s[^<>]{0,500})?\/?>/i.test(
      text,
    )
  ) {
    add('html', 0.7);
  } else if (/^<([A-Za-z_][\w:.-]*)[^>]*>[\s\S]*<\/\1>\s*$/.test(text) && !/^<\?xml\b/.test(text)) {
    add('xml', 0.75);
  }

  if (!oneLine && !url) {
    const vote = voteDelimiter(text);
    if (vote && opener !== '{' && opener !== '[') add('csv', vote.delimiter === '\t' ? 0.8 : 0.7);
    if (looksLikeYaml(text) && !vote) add('yaml', 0.65);
    const markdown = markdownScore(text);
    if (markdown >= 2) add('markdown', Math.min(0.9, 0.5 + markdown * 0.1));
  }
  // Plain English can open like a query; a query has symbols or shouted keywords.
  if (
    SQL.test(text) &&
    (/[*;=(),]/.test(text) || /\b(SELECT|INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|WITH)\b/.test(text))
  ) {
    add('sql', 0.8);
  }

  const compact = text.replace(/\s+/g, '');
  const hexDigits = compact.replace(/0x/gi, '').replace(/[:,-]/g, '');
  const isHex = /^[0-9a-f]+$/i.test(hexDigits) && hexDigits.length % 2 === 0;
  const hashLength = [32, 40, 56, 64, 96, 128].includes(text.length);
  if (
    oneLine &&
    ((/^[0-9a-f]+$/i.test(text) && hashLength && /[a-f]/i.test(text)) ||
      /^\$(2[aby]|argon2(id|i|d))\$/.test(text))
  ) {
    add('hashString', 0.85);
  }
  if (
    isHex &&
    hexDigits.length >= 8 &&
    /[a-f]/i.test(hexDigits) &&
    wordCount(text) <= hexDigits.length / 2
  ) {
    add('hex', hashLength && oneLine ? 0.6 : 0.75);
  }
  if (
    !isHex &&
    !url &&
    // Base64 is wrapped onto lines, never spaced out like words.
    !/[ \t]/.test(text) &&
    compact.length >= 16 &&
    /^[A-Za-z0-9+/_-]+={0,2}$/.test(compact) &&
    (compact.length + ((4 - (compact.length % 4)) % 4)) % 4 === 0 &&
    !/^\d+$/.test(compact) &&
    decodeBase64(compact.replace(/=+$/, '')) !== null &&
    !isJwt(text)
  ) {
    const mixed = /[a-z]/.test(compact) && /[A-Z]/.test(compact) && /\d/.test(compact);
    add('base64', compact.endsWith('=') || mixed || /[+/]/.test(compact) ? 0.85 : 0.45);
  }
  if (oneLine && (text.match(/%[0-9a-f]{2}/gi)?.length ?? 0) >= 2 && !/\s/.test(text) && !url) {
    add('percentEncoded', 0.8);
  }

  if (oneLine && isCron(text)) add('cron', 0.85);
  if (oneLine && COLOR.test(text)) add('color', /^#/.test(text) && text.length === 4 ? 0.8 : 0.95);

  if (/^\d{10}$|^\d{13}$/.test(text)) {
    const seconds = text.length === 13 ? Number(text) / 1000 : Number(text);
    // 1990-01-01 to 2100-01-01.
    if (seconds >= 631_152_000 && seconds < 4_102_444_800) add('unixTimestamp', 0.9);
  }
  if (oneLine && /^Mozilla\/\d\.\d \(/.test(text)) add('userAgent', 0.97);

  if (/^-----BEGIN [A-Z0-9 ]+-----/.test(text)) add('pemCertificate', 0.97);
  if (/^(ssh-(rsa|ed25519|dss)|ecdsa-sha2-\S+) [A-Za-z0-9+/]{20,}={0,3}( .*)?$/.test(firstLine)) {
    add('sshPublicKey', 0.97);
  }

  const names = headerNames(text);
  if (names.length >= 2) {
    const email =
      names.includes('received') || (names.includes('from') && names.includes('subject'));
    const lines = text.split(/\r?\n/);
    const http = lines.filter((line) => HTTP_HEADER_NAMES.test(line)).length;
    if (email) add('emailHeaders', 0.9);
    else if (http >= 2 || /^HTTP\/\d(\.\d)? \d{3}/.test(firstLine)) add('httpHeaders', 0.85);
  } else if (/^HTTP\/\d(\.\d)? \d{3}/.test(firstLine)) add('httpHeaders', 0.85);

  if (/^curl\s+\S/.test(text)) add('curlCommand', 0.97);
  if (/^docker\s+(container\s+)?run\s+\S/.test(text)) add('dockerRun', 0.97);

  if (oneLine) {
    if (isIban(text)) add('iban', 0.97);
    if (VAT.test(text.replace(/[\s.-]/g, '').toUpperCase()) && /^[A-Za-z]{2}/.test(text)) {
      add('vatNumber', 0.7);
    }
    const digits = text.replace(/[ -]/g, '');
    if (
      /^\d{13,19}$/.test(digits) &&
      /^[\d -]+$/.test(text) &&
      luhn(digits) &&
      !/^\d{13}$/.test(text)
    ) {
      add('cardNumber', 0.8);
    }
    if (/^v?\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$/.test(text)) add('semver', 0.9);
    if (/^\/.+\/[dgimsuvy]*$/.test(text) && !/^\/[\w.-]+(\/[\w.-]+)+\/?$/.test(text)) {
      add('regex', 0.8);
    }
    if (
      /^([a-z0-9-]+\.)*xn--[a-z0-9-]+(\.[a-z0-9-]+)*$/i.test(text) ||
      (/^[\p{L}\p{N}-]+(\.[\p{L}\p{N}-]+)+$/u.test(text) && /[^\u0000-\u007f]/.test(text))
    ) {
      add('idnDomain', 0.85);
    }
  }

  if (hasTwoBlocks(text)) add('twoBlocks', 0.6);

  if (found.every((match) => match.confidence < 0.8) && wordCount(text) > 3) add('prose', 0.5);

  return found
    .map((match, index) => ({ match, index }))
    .sort((a, b) => b.match.confidence - a.match.confidence || a.index - b.index)
    .map(({ match }) => match);
}

/** Text signals that are also a kind of file, so pasted text can be offered to file tools. */
const SIGNAL_KINDS: Partial<Record<TextSignal, { kind: string; extension: string }>> = {
  json: { kind: 'application/json', extension: 'json' },
  csv: { kind: 'text/csv', extension: 'csv' },
  xml: { kind: 'application/xml', extension: 'xml' },
  yaml: { kind: 'application/yaml', extension: 'yaml' },
  markdown: { kind: 'text/markdown', extension: 'md' },
  sql: { kind: 'application/sql', extension: 'sql' },
  html: { kind: 'text/html', extension: 'html' },
};

/** The file kind and extension pasted text would have if saved as a file. */
export function textFileKind(matches: readonly TextMatch[]): { kind: string; extension: string } {
  for (const match of matches) {
    const known = SIGNAL_KINDS[match.signal];
    if (known && match.confidence >= 0.6) return known;
  }
  return { kind: 'text/plain', extension: 'txt' };
}
