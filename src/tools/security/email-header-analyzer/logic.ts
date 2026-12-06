import { base64ToBytes } from '@/engines/base64';
import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutRow, ReadoutSection, Tone } from '@/lib/readout';
import { s } from './strings';

export type Header = { name: string; value: string };

/** How much of a file is read: headers come first, and are never near this long. */
export const HEAD_BYTES = 1024 * 1024;

/**
 * The header block of a message: everything before the first blank line,
 * with folded lines joined. An mbox "From " separator line is skipped.
 */
export function parseHeaderBlock(text: string): Header[] {
  const lines = text
    .replace(/^﻿/, '')
    .replace(/^\s*[\r\n]+/, '')
    .split(/\r\n|\r|\n/);
  const headers: Header[] = [];
  for (const [index, line] of lines.entries()) {
    if (line.trim() === '') {
      if (headers.length > 0) break;
      continue;
    }
    if (index === 0 && line.startsWith('From ')) continue;
    const previous = headers[headers.length - 1];
    if (/^[ \t]/.test(line)) {
      if (previous) previous.value = `${previous.value} ${line.trim()}`;
      continue;
    }
    const match = /^([!-9;-~]+)[ \t]*:[ \t]*(.*)$/.exec(line);
    if (match) headers.push({ name: match[1] ?? '', value: (match[2] ?? '').trim() });
  }
  return headers;
}

function all(headers: readonly Header[], name: string): string[] {
  const key = name.toLowerCase();
  return headers.filter((h) => h.name.toLowerCase() === key).map((h) => h.value);
}

function first(headers: readonly Header[], name: string): string | undefined {
  return all(headers, name)[0];
}

// ---------------------------------------------------------------------------
// Dates

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
// Zone names RFC 5322 still allows for old mail, in minutes east of UTC.
const ZONES: Record<string, number> = {
  ut: 0,
  utc: 0,
  gmt: 0,
  z: 0,
  est: -300,
  edt: -240,
  cst: -360,
  cdt: -300,
  mst: -420,
  mdt: -360,
  pst: -480,
  pdt: -420,
};

/**
 * Milliseconds since 1970 for an RFC 5322 date ("Tue, 3 Nov 2026 09:02:03 +0000"),
 * or null. Parsed by hand: browsers disagree on what Date accepts.
 */
export function parseMailDate(text: string): number | null {
  const match =
    /(\d{1,2})\s+([A-Za-z]{3})[a-z]*\s+(\d{2,4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([+-]\d{4}|[A-Za-z]{1,3})?/.exec(
      text,
    );
  if (!match) return null;
  const [, day, monthName, yearText, hour, minute, second, zone] = match;
  const month = MONTHS.indexOf((monthName ?? '').toLowerCase());
  if (month < 0) return null;
  let year = Number(yearText);
  if ((yearText ?? '').length === 2) year += year >= 50 ? 1900 : 2000;
  const values = [Number(day), Number(hour), Number(minute), Number(second ?? 0)];
  const [d = 0, h = 0, m = 0, sec = 0] = values;
  if (d < 1 || d > 31 || h > 23 || m > 59 || sec > 60) return null;
  let offset = 0;
  if (zone && /^[+-]\d{4}$/.test(zone)) {
    const sign = zone.startsWith('-') ? -1 : 1;
    offset = sign * (Number(zone.slice(1, 3)) * 60 + Number(zone.slice(3, 5)));
  } else if (zone) {
    offset = ZONES[zone.toLowerCase()] ?? 0;
  }
  return Date.UTC(year, month, d, h, m, Math.min(sec, 59)) - offset * 60_000;
}

export function formatUtc(ms: number): string {
  const date = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`;
}

export function formatDelay(ms: number): string {
  const negative = ms < 0;
  const total = Math.round(Math.abs(ms) / 1000);
  let text: string;
  if (total < 60) text = s.seconds(total);
  else if (total < 3600) text = s.minutes(Math.floor(total / 60), total % 60);
  else if (total < 86_400)
    text = s.hours(Math.floor(total / 3600), Math.floor((total % 3600) / 60));
  else text = s.days(Math.floor(total / 86_400), Math.floor((total % 86_400) / 3600));
  return negative ? s.negative(text) : text;
}

// ---------------------------------------------------------------------------
// Received

export type Hop = {
  from?: string;
  by?: string;
  with?: string;
  time: number | null;
};

/** Removes (comments), which may nest. */
function stripComments(text: string): string {
  let out = '';
  let depth = 0;
  for (const char of text) {
    if (char === '(') depth += 1;
    else if (char === ')' && depth > 0) depth -= 1;
    else if (depth === 0) out += char;
  }
  return out;
}

export function parseReceived(value: string): Hop {
  const semicolon = value.lastIndexOf(';');
  const clauses = semicolon >= 0 ? value.slice(0, semicolon) : value;
  const time = semicolon >= 0 ? parseMailDate(value.slice(semicolon + 1)) : null;
  const plain = stripComments(clauses);
  // A "from" inside a comment, as in Postfix's "(Postfix, from userid 1000)", is not a clause.
  const fromMatch = /(?:^|\s)from\s/i.test(plain)
    ? /(?:^|\s)from\s+(\S+)(?:\s+\(([^)]*)\))?/i.exec(clauses)
    : null;
  const ip = /\[(?:IPv6:)?([0-9a-fA-F:.]+)\]/.exec(fromMatch?.[2] ?? '')?.[1];
  const by = /(?:^|\s)by\s+(\S+)/i.exec(plain)?.[1];
  const protocol = /(?:^|\s)with\s+(\S+)/i.exec(plain)?.[1];
  const hop: Hop = { time };
  const fromHost = fromMatch?.[1]?.replace(/\.$/, '');
  if (fromHost) hop.from = ip ? `${fromHost} [${ip}]` : fromHost;
  if (by) hop.by = by.replace(/\.$/, '');
  if (protocol) hop.with = protocol;
  return hop;
}

// ---------------------------------------------------------------------------
// Authentication results

export type AuthResult = {
  source: string;
  method: string;
  result: string;
  detail: string;
};

/** Parses one Authentication-Results (or ARC-Authentication-Results) value. */
export function parseAuthResults(value: string, arc = false): AuthResult[] {
  let text = stripComments(value);
  let instance = '';
  if (arc) {
    const match = /^\s*i\s*=\s*(\d+)\s*;/.exec(text);
    if (match) {
      instance = match[1] ?? '';
      text = text.slice(match[0].length);
    }
  }
  const [serverPart = '', ...parts] = text.split(';');
  const server = serverPart.trim().split(/\s+/)[0] ?? '';
  const source = arc && instance ? s.arcSource(instance, server) : server;
  const results: AuthResult[] = [];
  for (const part of parts) {
    const match = /^\s*([a-z0-9-]+)\s*=\s*([a-z0-9-]+)\s*(.*)$/is.exec(part);
    if (!match) continue;
    results.push({
      source,
      method: (match[1] ?? '').toLowerCase(),
      result: (match[2] ?? '').toLowerCase(),
      detail: (match[3] ?? '').replace(/\s+/g, ' ').trim(),
    });
  }
  return results;
}

export function parseReceivedSpf(value: string): AuthResult | null {
  const result = /^\s*([a-z]+)/i.exec(value)?.[1]?.toLowerCase();
  if (!result) return null;
  return { source: s.receivedSpfSource, method: 'spf', result, detail: '' };
}

export type DkimSignature = { domain: string; selector: string; algorithm: string };

export function parseDkimSignature(value: string): DkimSignature {
  const tags = new Map<string, string>();
  for (const part of value.split(';')) {
    const eq = part.indexOf('=');
    if (eq > 0)
      tags.set(part.slice(0, eq).trim().toLowerCase(), part.slice(eq + 1).replace(/\s+/g, ''));
  }
  return {
    domain: tags.get('d') ?? '',
    selector: tags.get('s') ?? '',
    algorithm: tags.get('a') ?? '',
  };
}

// ---------------------------------------------------------------------------
// Encoded words (RFC 2047): =?charset?B|Q?text?=

function decodeWord(charset: string, encoding: string, text: string): string | null {
  let bytes: Uint8Array;
  if (encoding.toUpperCase() === 'B') {
    try {
      bytes = base64ToBytes(text);
    } catch {
      return null;
    }
  } else {
    const out: number[] = [];
    const q = text.replace(/_/g, ' ');
    for (let index = 0; index < q.length; index += 1) {
      const char = q[index] ?? '';
      if (char === '=' && /^[0-9A-Fa-f]{2}$/.test(q.slice(index + 1, index + 3))) {
        out.push(parseInt(q.slice(index + 1, index + 3), 16));
        index += 2;
      } else {
        out.push(char.charCodeAt(0) & 0xff);
      }
    }
    bytes = Uint8Array.from(out);
  }
  try {
    return new TextDecoder(charset.split('*')[0]).decode(bytes);
  } catch {
    return null;
  }
}

export function decodeEncodedWords(value: string): string {
  // White space between two encoded words is not part of the text.
  return value
    .replace(/(\?=)\s+(=\?)/g, '$1$2')
    .replace(
      /=\?([^?\s]+)\?([BbQq])\?([^?\s]*)\?=/g,
      (whole, charset: string, encoding: string, text: string) =>
        decodeWord(charset, encoding, text) ?? whole,
    );
}

function domainOf(address: string | undefined): string | null {
  if (!address) return null;
  const angle = /<([^>]*)>/.exec(address)?.[1] ?? address;
  const domain = /@([A-Za-z0-9.-]+)/.exec(angle)?.[1];
  return domain ? domain.toLowerCase().replace(/\.$/, '') : null;
}

/** Whether two domains belong together: equal, or one a subdomain of the other. */
function related(a: string, b: string): boolean {
  return a === b || a.endsWith(`.${b}`) || b.endsWith(`.${a}`);
}

// ---------------------------------------------------------------------------
// The readout

const RESULT_TONE: Record<string, Tone> = {
  pass: 'ok',
  fail: 'danger',
  permerror: 'danger',
  softfail: 'warn',
  neutral: 'warn',
  none: 'warn',
  temperror: 'warn',
  policy: 'warn',
};

export function inspectHeaders(text: string, partial = false): Readout {
  if (text.trim() === '') throw new ToolError(s.empty);
  const headers = parseHeaderBlock(text);
  if (headers.length === 0) throw new ToolError(s.noHeaders);

  // Received lines are added at the top as a message travels, so the last is the first hop.
  const hops = all(headers, 'received').map(parseReceived).reverse();
  const sent = parseMailDate(first(headers, 'date') ?? '');
  const notes: ReadoutSection[] = [];

  let previous = sent;
  let skew = false;
  const hopRows = hops.map((hop, index) => {
    let delay = '';
    if (hop.time !== null && previous !== null) {
      const ms = hop.time - previous;
      if (ms < -1000) skew = true;
      delay = formatDelay(ms);
    }
    if (hop.time !== null) previous = hop.time;
    return [
      String(index + 1),
      hop.from ?? '',
      hop.by ?? '',
      hop.with ?? '',
      hop.time === null ? s.unknownTime : formatUtc(hop.time),
      delay,
    ];
  });
  const times = hops.flatMap((hop) => (hop.time === null ? [] : [hop.time]));
  const start = sent ?? times[0];
  const end = times[times.length - 1];
  const total = start !== undefined && end !== undefined ? end - start : null;

  // Authentication: the topmost Authentication-Results is the receiving server's own.
  const auth = all(headers, 'authentication-results').flatMap((v) => parseAuthResults(v));
  const arc = all(headers, 'arc-authentication-results').flatMap((v) => parseAuthResults(v, true));
  const receivedSpf = all(headers, 'received-spf').flatMap((v) => parseReceivedSpf(v) ?? []);
  const topSource = auth[0]?.source;
  // A message may carry several DKIM signatures; one that passed is enough.
  const topResult = (method: string): string | undefined => {
    const results = auth.filter((r) => r.source === topSource && r.method === method);
    return results.find((r) => r.result === 'pass')?.result ?? results[0]?.result;
  };
  const verdict = (method: string): string | undefined =>
    topResult(method) ??
    (method === 'spf' ? receivedSpf[0]?.result : undefined) ??
    arc.find((r) => r.method === method)?.result;
  const checks = { spf: verdict('spf'), dkim: verdict('dkim'), dmarc: verdict('dmarc') };

  const failed = Object.entries(checks).filter(([, r]) => r === 'fail' || r === 'permerror');
  const weak = Object.entries(checks).filter(
    ([, r]) => r !== undefined && r !== 'pass' && r !== 'fail' && r !== 'permerror',
  );
  const names = (list: [string, string | undefined][]) =>
    list.map(([m]) => m.toUpperCase()).join(', ');
  if (failed.length > 0)
    notes.push({ kind: 'note', tone: 'danger', text: s.authFailed(names(failed)) });
  else if (weak.length > 0)
    notes.push({ kind: 'note', tone: 'warn', text: s.authWeak(names(weak)) });
  else if (checks.spf === 'pass' && checks.dkim === 'pass' && checks.dmarc === 'pass') {
    notes.push({ kind: 'note', tone: 'ok', text: s.authPassed });
  }
  if (hops.length === 0) notes.push({ kind: 'note', tone: 'warn', text: s.noHops });
  if (skew) notes.push({ kind: 'note', tone: 'warn', text: s.clockSkew });

  const fromDomain = domainOf(first(headers, 'from'));
  const replyDomain = domainOf(first(headers, 'reply-to'));
  const bounceDomain = domainOf(first(headers, 'return-path'));
  if (fromDomain && replyDomain && !related(fromDomain, replyDomain)) {
    notes.push({ kind: 'note', tone: 'warn', text: s.replyToDiffers(replyDomain, fromDomain) });
  }
  if (fromDomain && bounceDomain && !related(fromDomain, bounceDomain)) {
    notes.push({ kind: 'note', tone: 'info', text: s.returnPathDiffers(bounceDomain, fromDomain) });
  }
  if (partial) notes.push({ kind: 'note', tone: 'neutral', text: s.partialFile });

  const sections: ReadoutSection[] = [
    {
      kind: 'stats',
      stats: [
        { label: s.totalTime, value: total === null ? s.unknownTime : formatDelay(total) },
        { label: s.hops, value: String(hops.length) },
        { label: s.spf, value: checks.spf ?? s.notChecked },
        { label: s.dkim, value: checks.dkim ?? s.notChecked },
        { label: s.dmarc, value: checks.dmarc ?? s.notChecked },
      ],
    },
    ...notes,
  ];

  const fieldRows: ReadoutRow[] = [];
  const addRow = (label: string, name: string, decode = false) => {
    const value = first(headers, name);
    if (value !== undefined) {
      fieldRows.push({ label, value: decode ? decodeEncodedWords(value) : value, copy: true });
    }
  };
  addRow(s.from, 'from', true);
  addRow(s.to, 'to', true);
  addRow(s.cc, 'cc', true);
  addRow(s.replyTo, 'reply-to', true);
  addRow(s.returnPath, 'return-path');
  addRow(s.subject, 'subject', true);
  addRow(s.date, 'date');
  addRow(s.messageId, 'message-id');
  const mailer = first(headers, 'x-mailer') ?? first(headers, 'user-agent');
  if (mailer) fieldRows.push({ label: s.mailer, value: decodeEncodedWords(mailer) });
  if (fieldRows.length > 0) sections.push({ kind: 'rows', title: s.message, rows: fieldRows });

  if (hops.length > 0) {
    sections.push({
      kind: 'table',
      title: s.route,
      columns: [s.colHop, s.colFrom, s.colBy, s.colWith, s.colTime, s.colDelay],
      rows: hopRows,
      numeric: [0],
    });
  }
  const authRows = [...auth, ...receivedSpf, ...arc].map((r) => [
    r.source,
    r.method.toUpperCase(),
    r.result,
    r.detail,
  ]);
  if (authRows.length > 0) {
    sections.push({
      kind: 'table',
      title: s.authTitle,
      columns: [s.colSource, s.colMethod, s.colResult, s.colDetail],
      rows: authRows,
    });
    sections.push({ kind: 'note', tone: 'neutral', text: s.trustNote });
  }
  const signatures = all(headers, 'dkim-signature').map(parseDkimSignature);
  if (signatures.length > 0) {
    sections.push({
      kind: 'table',
      title: s.signaturesTitle,
      columns: [s.colDomain, s.colSelector, s.colAlgorithm],
      rows: signatures.map((sig) => [sig.domain, sig.selector, sig.algorithm]),
    });
  }

  const tone: Tone =
    failed.length > 0
      ? 'danger'
      : checks.dmarc
        ? (RESULT_TONE[checks.dmarc] ?? 'neutral')
        : 'neutral';
  return {
    summary: {
      tone,
      text:
        total === null ? s.summaryNoTime(hops.length) : s.summary(hops.length, formatDelay(total)),
    },
    sections,
  };
}
