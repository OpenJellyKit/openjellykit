import type { GeneralName, GeneralNames } from 'pkijs';
import { toHex } from '@/engines/hex-dump';
import { formatIpv4, formatIpv6, octets, parseIpv4, parseIpv6 } from '@/engines/ip-address';
import { ToolError, isToolError } from '@/lib/errors';
import { lazyLib } from '@/lib/lazy';
import { loadPki } from './load';
import { formatName, readName } from './names';
import { s } from './strings';

/**
 * One subject alternative name. `value` is what the certificate holds: host
 * names and e-mail domains in ASCII (`xn--` form for internationalised ones),
 * IP addresses in their usual text form. `unicode` is the same name with its
 * `xn--` labels decoded, present only when that differs from `value`.
 *
 * Kinds a person can write: dns, ip, email, uri. Kinds that are only read:
 * directory (an RFC 4514 name), registeredId (an OID), otherName (its type OID
 * and, when it is a string, its value), other (x400Address, ediPartyName).
 */
export type SanEntry = {
  kind: 'dns' | 'ip' | 'email' | 'uri' | 'directory' | 'registeredId' | 'otherName' | 'other';
  value: string;
  unicode?: string;
};

/** The most alternative names `parseSanList` accepts. */
export const MAX_SANS = 100;

const loadPunycode = lazyLib(async () => (await import('punycode/punycode.js')).default);

const LABEL = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/;

async function toAsciiHost(input: string, original: string, allowWildcard: boolean) {
  const punycode = await loadPunycode();
  const host = input.normalize('NFC').toLowerCase().replace(/\.$/, '');
  let ascii: string;
  try {
    ascii = punycode.toASCII(host);
  } catch (error) {
    throw new ToolError(s.badIdn(original), { cause: error });
  }
  const labels = ascii.split('.');
  if (labels.includes('*') || ascii.includes('*')) {
    if (!allowWildcard || labels[0] !== '*' || labels.indexOf('*', 1) !== -1 || labels.length < 3) {
      throw new ToolError(s.badWildcard(original));
    }
  }
  if (ascii.length > 253 || labels.some((label) => label.length > 63)) {
    throw new ToolError(s.hostTooLong(original));
  }
  const checked = labels[0] === '*' ? labels.slice(1) : labels;
  if (checked.some((label) => !LABEL.test(label))) throw new ToolError(s.badHost(original));
  return ascii;
}

async function unicodeHost(ascii: string): Promise<string | undefined> {
  if (!/(^|\.)xn--/i.test(ascii)) return undefined;
  const punycode = await loadPunycode();
  try {
    const unicode = punycode.toUnicode(ascii);
    return unicode === ascii ? undefined : unicode;
  } catch {
    return undefined;
  }
}

function withUnicode(entry: SanEntry, unicode: string | undefined): SanEntry {
  return unicode === undefined ? entry : { ...entry, unicode };
}

function parseIp(value: string): SanEntry {
  try {
    if (!value.includes(':')) return { kind: 'ip', value: formatIpv4(parseIpv4(value)) };
    const parsed = parseIpv6(value);
    if (parsed.zone !== null) throw new ToolError(s.ipZone(value));
    return { kind: 'ip', value: formatIpv6(parsed.value, { mixed: false }) };
  } catch (error) {
    if (isToolError(error) && error.message === s.ipZone(value)) throw error;
    const detail = isToolError(error) ? error.message : undefined;
    throw new ToolError(s.badIp(value), { detail, cause: error });
  }
}

async function parseEmail(value: string): Promise<SanEntry> {
  const at = value.lastIndexOf('@');
  const local = value.slice(0, at);
  const domain = value.slice(at + 1);
  if (at <= 0 || domain === '' || /[\s@<>()[\]\\,;:"]/.test(local)) {
    throw new ToolError(s.badEmail(value));
  }
  if (/[^\u0000-\u007f]/u.test(local)) throw new ToolError(s.emailNotAscii(value));
  const ascii = await toAsciiHost(domain, value, false);
  const unicode = await unicodeHost(ascii);
  return withUnicode(
    { kind: 'email', value: `${local}@${ascii}` },
    unicode && `${local}@${unicode}`,
  );
}

function parseUri(value: string): SanEntry {
  if (/[^\u0000-\u007f]/u.test(value)) throw new ToolError(s.uriNotAscii(value));
  if (!/^[a-z][a-z0-9+.-]*:\S+$/i.test(value)) throw new ToolError(s.badUri(value));
  return { kind: 'uri', value };
}

async function parseDns(value: string): Promise<SanEntry> {
  const ascii = await toAsciiHost(value, value, true);
  return withUnicode({ kind: 'dns', value: ascii }, await unicodeHost(ascii));
}

const PREFIX = /^(dns|ip|ip address|email|uri):\s*/i;

/**
 * Reads one alternative name as a person writes it. An OpenSSL-style prefix
 * (`DNS:`, `IP:`, `email:`, `URI:`) decides the kind; without one, an IPv4 or
 * IPv6 address is an IP, text with an @ is an e-mail address, text with a
 * scheme is a URI and anything else is a host name (a leading `*.` wildcard
 * allowed). Unicode host names are converted to `xn--` form.
 */
export async function parseSan(text: string): Promise<SanEntry> {
  const trimmed = text.trim();
  const prefix = PREFIX.exec(trimmed);
  const value = prefix ? trimmed.slice(prefix[0].length) : trimmed;
  const kind = prefix?.[1]?.toLowerCase();
  if (kind === 'ip' || kind === 'ip address') return parseIp(value);
  if (kind === 'email') return parseEmail(value);
  if (kind === 'uri') return parseUri(value);
  if (kind === 'dns') return parseDns(value);
  if (
    /^\d+(\.\d+){3}$/.test(value) ||
    (value.includes(':') && /^\[?[0-9a-f:.]+(%[^\]]*)?\]?$/i.test(value))
  ) {
    return parseIp(value);
  }
  if (value.includes('@')) return parseEmail(value);
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return parseUri(value);
  return parseDns(value);
}

/**
 * Reads a list of alternative names separated by line breaks, commas or
 * spaces (see `parseSan`). Duplicates are dropped; an empty list is allowed.
 */
export async function parseSanList(text: string): Promise<SanEntry[]> {
  // "IP Address:" (as OpenSSL prints it) and "DNS: name" would otherwise split at the space.
  const tokens = text
    .replace(/\bip address:\s*/gi, 'IP:')
    .replace(/\b(dns|ip|email|uri):\s+/gi, '$1:')
    .split(/[\s,]+/)
    .filter((token) => token !== '');
  const entries: SanEntry[] = [];
  const seen = new Set<string>();
  for (const token of tokens) {
    const entry = await parseSan(token);
    const key = `${entry.kind} ${entry.value}`;
    if (seen.has(key)) continue;
    seen.add(key);
    entries.push(entry);
    if (entries.length > MAX_SANS) throw new ToolError(s.tooManySans(MAX_SANS));
  }
  return entries;
}

function ipBytes(value: string): Uint8Array<ArrayBuffer> {
  if (!value.includes(':')) return Uint8Array.from(octets(parseIpv4(value)));
  let number = parseIpv6(value).value;
  const bytes = new Uint8Array(16);
  for (let index = 15; index >= 0; index -= 1) {
    bytes[index] = Number(number & 0xffn);
    number >>= 8n;
  }
  return bytes;
}

const GENERAL_NAME_TYPE = { email: 1, dns: 2, uri: 6, ip: 7 } as const;

/**
 * The GeneralNames for a list of dns, ip, email and uri entries, as the
 * subjectAltName extension holds them. Entries should come from `parseSan`
 * or `parseSanList`, which have already checked and converted them.
 */
export async function buildGeneralNames(entries: readonly SanEntry[]): Promise<GeneralNames> {
  const { pkijs, asn1js } = await loadPki();
  const names = entries.map((entry) => {
    if (entry.kind === 'ip') {
      return new pkijs.GeneralName({
        type: GENERAL_NAME_TYPE.ip,
        value: new asn1js.OctetString({ valueHex: ipBytes(entry.value) }),
      });
    }
    if (entry.kind === 'dns' || entry.kind === 'email' || entry.kind === 'uri') {
      return new pkijs.GeneralName({ type: GENERAL_NAME_TYPE[entry.kind], value: entry.value });
    }
    throw new ToolError(s.badSanKind(entry.kind));
  });
  return new pkijs.GeneralNames({ names });
}

function ipText(bytes: Uint8Array): string {
  if (bytes.length === 4) return Array.from(bytes).join('.');
  if (bytes.length === 16) {
    let value = 0n;
    for (const byte of bytes) value = (value << 8n) | BigInt(byte);
    return formatIpv6(value, { mixed: false });
  }
  return toHex(bytes, ':');
}

type Asn1Like = {
  valueBlock?: { value?: unknown; valueHexView?: Uint8Array; toString?: () => string };
  toBER?: () => ArrayBuffer;
};

function asn1Hex(value: Asn1Like | undefined): string {
  return value?.toBER ? toHex(new Uint8Array(value.toBER()), '') : '';
}

/**
 * The entries of a parsed GeneralNames (a subjectAltName or issuerAltName
 * extension), in order, with internationalised host names decoded alongside.
 */
export async function readGeneralNames(names: readonly GeneralName[]): Promise<SanEntry[]> {
  const entries: SanEntry[] = [];
  for (const name of names) {
    const value = name.value as unknown;
    switch (name.type) {
      case 1: {
        const text = String(value);
        const at = text.lastIndexOf('@');
        const unicode = at >= 0 ? await unicodeHost(text.slice(at + 1)) : undefined;
        entries.push(
          withUnicode({ kind: 'email', value: text }, unicode && `${text.slice(0, at)}@${unicode}`),
        );
        break;
      }
      case 2: {
        const text = String(value);
        entries.push(withUnicode({ kind: 'dns', value: text }, await unicodeHost(text)));
        break;
      }
      case 6:
        entries.push({ kind: 'uri', value: String(value) });
        break;
      case 7: {
        const bytes = (value as Asn1Like).valueBlock?.valueHexView ?? new Uint8Array(0);
        entries.push({ kind: 'ip', value: ipText(bytes) });
        break;
      }
      case 4:
        entries.push({
          kind: 'directory',
          value: formatName(readName(value as Parameters<typeof readName>[0])),
        });
        break;
      case 8:
        entries.push({ kind: 'registeredId', value: String(value) });
        break;
      case 0: {
        // [0] { type-id OID, [0] EXPLICIT value }
        const parts = (value as { valueBlock?: { value?: Asn1Like[] } }).valueBlock?.value ?? [];
        const type = parts[0]?.valueBlock?.toString?.() ?? '';
        const explicit = parts[1] as { valueBlock?: { value?: Asn1Like[] } } | undefined;
        const inner = explicit?.valueBlock?.value?.[0];
        const text = inner?.valueBlock?.value;
        entries.push({
          kind: 'otherName',
          value: typeof text === 'string' ? `${type} ${text}` : `${type} #${asn1Hex(inner)}`,
        });
        break;
      }
      default:
        entries.push({ kind: 'other', value: `#${asn1Hex(value as Asn1Like)}` });
    }
  }
  return entries;
}
