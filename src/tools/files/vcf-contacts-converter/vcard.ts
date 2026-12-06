import {
  addressIsEmpty,
  displayName,
  emptyContact,
  type Address,
  type Contact,
  type Typed,
} from './contact';

/*
 * vCard 2.1, 3.0 and 4.0 (RFC 6350) reading, and 3.0 or 4.0 writing. Reading is
 * forgiving, as files from phones and mail programs bend the rules: bare 2.1
 * type words, quoted-printable values with soft line breaks, a missing END.
 */

type Line = {
  group: string;
  name: string;
  params: Map<string, string[]>;
  value: string;
  raw: string;
};

const KNOWN = new Set([
  'FN',
  'N',
  'NICKNAME',
  'ORG',
  'TITLE',
  'BDAY',
  'NOTE',
  'EMAIL',
  'TEL',
  'ADR',
  'URL',
]);
// Written fresh on output, so the copies read from input are dropped.
const DROPPED = new Set(['BEGIN', 'END', 'VERSION', 'PRODID', 'REV']);
// Type words that are not worth carrying: they say nothing a reader shows.
const NOISE_TYPES = new Set(['internet', 'x400', 'voice', 'pref', 'msg']);

/** Joins folded lines: a line starting with a space or tab continues the one before. */
function unfold(text: string): string[] {
  const physical = text.replace(/\r\n?/g, '\n').split('\n');
  const lines: string[] = [];
  for (const line of physical) {
    const previous = lines[lines.length - 1];
    if ((line.startsWith(' ') || line.startsWith('\t')) && previous !== undefined) {
      lines[lines.length - 1] = previous + line.slice(1);
    } else if (
      previous !== undefined &&
      previous.endsWith('=') &&
      /ENCODING=QUOTED-PRINTABLE|;QUOTED-PRINTABLE(;|$)/i.test(previous.split(':')[0] ?? '')
    ) {
      // A quoted-printable soft line break: "=" at the end, the value goes on.
      lines[lines.length - 1] = previous.slice(0, -1) + line;
    } else lines.push(line);
  }
  return lines;
}

/** Splits on a separator outside double quotes. */
function splitOutsideQuotes(text: string, separator: string): string[] {
  const parts: string[] = [];
  let current = '';
  let quoted = false;
  for (const char of text) {
    if (char === '"') quoted = !quoted;
    if (char === separator && !quoted) {
      parts.push(current);
      current = '';
    } else current += char;
  }
  parts.push(current);
  return parts;
}

function parseLine(raw: string): Line | null {
  let quoted = false;
  let colon = -1;
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === '"') quoted = !quoted;
    else if (raw[i] === ':' && !quoted) {
      colon = i;
      break;
    }
  }
  if (colon <= 0) return null;
  const [head = '', ...paramParts] = splitOutsideQuotes(raw.slice(0, colon), ';');
  const dot = head.lastIndexOf('.');
  const params = new Map<string, string[]>();
  for (const part of paramParts) {
    const eq = part.indexOf('=');
    // vCard 2.1 writes type words bare: TEL;WORK;VOICE:…
    const key = (eq < 0 ? 'TYPE' : part.slice(0, eq)).trim().toUpperCase();
    const rawValue = eq < 0 ? part : part.slice(eq + 1);
    const values = rawValue
      .replace(/"/g, '')
      .split(',')
      .map((v) => v.trim());
    params.set(key, [...(params.get(key) ?? []), ...values.filter(Boolean)]);
  }
  return {
    group: dot > 0 ? head.slice(0, dot) : '',
    name: (dot > 0 ? head.slice(dot + 1) : head).trim().toUpperCase(),
    params,
    value: raw.slice(colon + 1),
    raw,
  };
}

function decodeQuotedPrintable(value: string, charset: string): string {
  const bytes: number[] = [];
  for (let i = 0; i < value.length; i++) {
    const char = value[i];
    const hex = value.slice(i + 1, i + 3);
    if (char === '=' && /^[0-9A-Fa-f]{2}$/.test(hex)) {
      bytes.push(parseInt(hex, 16));
      i += 2;
    } else {
      for (const byte of new TextEncoder().encode(char)) bytes.push(byte);
    }
  }
  let decoder: TextDecoder;
  try {
    decoder = new TextDecoder(charset || 'utf-8');
  } catch {
    decoder = new TextDecoder('utf-8');
  }
  return decoder.decode(new Uint8Array(bytes));
}

/** Text value escapes: \n, \, \; and \\. */
export function unescapeText(value: string): string {
  return value.replace(/\\([nN,;:\\])/g, (_, char: string) =>
    char === 'n' || char === 'N' ? '\n' : char,
  );
}

/** Splits a structured value (N, ADR) on its unescaped semicolons. */
function components(value: string): string[] {
  const parts: string[] = [];
  let current = '';
  for (let i = 0; i < value.length; i++) {
    const char = value[i];
    if (char === '\\' && i + 1 < value.length) {
      current += char + value[i + 1];
      i++;
    } else if (char === ';') {
      parts.push(current);
      current = '';
    } else current += char;
  }
  parts.push(current);
  return parts.map((part) => unescapeText(part).trim());
}

// vCard 2.1 may also write an encoding as a bare word, which the parser files under TYPE.
const BARE_ENCODINGS = new Set(['quoted-printable', 'base64', '7bit', '8bit']);

function typesOf(line: Line): string[] {
  const types = (line.params.get('TYPE') ?? []).map((t) => t.toLowerCase());
  return [...new Set(types)].filter(
    (t) => !NOISE_TYPES.has(t) && !BARE_ENCODINGS.has(t) && /^[a-z0-9-]+$/.test(t),
  );
}

function valueOf(line: Line): string {
  const encoding = [...(line.params.get('ENCODING') ?? []), ...(line.params.get('TYPE') ?? [])].map(
    (e) => e.toUpperCase(),
  );
  if (encoding.includes('QUOTED-PRINTABLE')) {
    return decodeQuotedPrintable(line.value, line.params.get('CHARSET')?.[0] ?? 'utf-8');
  }
  return line.value;
}

function apply(contact: Contact, line: Line): void {
  const value = valueOf(line);
  const text = () => unescapeText(value).trim();
  const typed = (): Typed => ({ value: text(), types: typesOf(line) });
  switch (line.name) {
    case 'FN':
      contact.fullName ||= text();
      break;
    case 'N': {
      const [family = '', given = '', additional = '', prefix = '', suffix = ''] =
        components(value);
      Object.assign(contact, { family, given, additional, prefix, suffix });
      break;
    }
    case 'NICKNAME':
      contact.nickname ||= text();
      break;
    case 'ORG':
      contact.org ||= components(value).filter(Boolean).join(', ');
      break;
    case 'TITLE':
      contact.title ||= text();
      break;
    case 'BDAY':
      contact.birthday ||= text();
      break;
    case 'NOTE':
      contact.note = contact.note ? `${contact.note}\n${text()}` : text();
      break;
    case 'EMAIL':
      if (text()) contact.emails.push(typed());
      break;
    case 'TEL':
      // vCard 4.0 may write a phone as a URI: tel:+1-555-0100.
      if (text()) contact.phones.push({ ...typed(), value: text().replace(/^tel:/i, '') });
      break;
    case 'URL':
      if (text()) contact.urls.push(typed());
      break;
    case 'ADR': {
      const [
        poBox = '',
        extended = '',
        street = '',
        locality = '',
        region = '',
        postalCode = '',
        country = '',
      ] = components(value);
      const address: Address = {
        poBox,
        extended,
        street,
        locality,
        region,
        postalCode,
        country,
        types: typesOf(line),
      };
      if (!addressIsEmpty(address)) contact.addresses.push(address);
      break;
    }
  }
}

/** Every contact in the text. Lines outside BEGIN:VCARD … END:VCARD are ignored. */
export function parseVcards(text: string): Contact[] {
  const contacts: Contact[] = [];
  let current: Contact | null = null;
  let depth = 0;
  for (const raw of unfold(text)) {
    const line = parseLine(raw);
    if (!line) continue;
    const word = line.value.trim().toUpperCase();
    if (line.name === 'BEGIN' && word === 'VCARD') {
      // A card nested inside another (2.1 AGENT) is skipped, not mixed in.
      if (current) depth++;
      else current = emptyContact();
      continue;
    }
    if (line.name === 'END' && word === 'VCARD') {
      if (depth > 0) depth--;
      else if (current) {
        contacts.push(current);
        current = null;
      }
      continue;
    }
    if (!current || depth > 0) continue;
    if (KNOWN.has(line.name)) apply(current, line);
    else if (!DROPPED.has(line.name)) current.extra.push(raw);
  }
  if (current) contacts.push(current);
  return contacts;
}

/* ---------- writing ---------- */

export type VcardVersion = '3.0' | '4.0';

function escapeText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

/** A component of N or ADR: commas inside are kept as list separators in 3.0 readers' eyes. */
function escapeComponent(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

/**
 * Folds a line at 75 octets, as the standard asks, never inside a UTF-8 sequence or an emoji.
 * Continuation lines start with one space.
 */
export function foldLine(line: string): string {
  const encoder = new TextEncoder();
  const out: string[] = [];
  let current = '';
  let size = 0;
  for (const char of line) {
    const width = encoder.encode(char).length;
    const limit = out.length === 0 ? 75 : 74;
    if (size + width > limit) {
      out.push(current);
      current = '';
      size = 0;
    }
    current += char;
    size += width;
  }
  out.push(current);
  return out.join('\r\n ');
}

function typeParam(types: readonly string[], version: VcardVersion): string {
  if (types.length === 0) return '';
  const list = types.map((t) => (version === '3.0' ? t.toUpperCase() : t));
  return version === '4.0' && list.length > 1
    ? `;TYPE="${list.join(',')}"`
    : `;TYPE=${list.join(',')}`;
}

/** One contact as a vCard, lines folded and ended with CRLF. */
export function writeVcard(contact: Contact, version: VcardVersion, keepExtra: boolean): string {
  const lines = ['BEGIN:VCARD', `VERSION:${version}`, `FN:${escapeText(displayName(contact))}`];
  const nameParts = [
    contact.family,
    contact.given,
    contact.additional,
    contact.prefix,
    contact.suffix,
  ];
  if (version === '3.0' || nameParts.some((part) => part.trim())) {
    lines.push(`N:${nameParts.map(escapeComponent).join(';')}`);
  }
  if (contact.nickname) lines.push(`NICKNAME:${escapeText(contact.nickname)}`);
  if (contact.org) lines.push(`ORG:${escapeComponent(contact.org)}`);
  if (contact.title) lines.push(`TITLE:${escapeText(contact.title)}`);
  if (contact.birthday) lines.push(`BDAY:${escapeText(contact.birthday)}`);
  for (const email of contact.emails) {
    lines.push(`EMAIL${typeParam(email.types, version)}:${escapeText(email.value)}`);
  }
  for (const phone of contact.phones) {
    lines.push(`TEL${typeParam(phone.types, version)}:${escapeText(phone.value)}`);
  }
  for (const a of contact.addresses) {
    const parts = [a.poBox, a.extended, a.street, a.locality, a.region, a.postalCode, a.country];
    lines.push(`ADR${typeParam(a.types, version)}:${parts.map(escapeComponent).join(';')}`);
  }
  for (const url of contact.urls) {
    lines.push(`URL${typeParam(url.types, version)}:${url.value.replace(/\r?\n/g, '')}`);
  }
  if (contact.note) lines.push(`NOTE:${escapeText(contact.note)}`);
  if (keepExtra) lines.push(...contact.extra);
  lines.push('END:VCARD');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}
