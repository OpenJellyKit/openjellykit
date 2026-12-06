import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

export type Algorithm = 'SHA1' | 'SHA256' | 'SHA512';
export type TotpConfig = {
  secret: Uint8Array<ArrayBuffer>;
  /** The secret in canonical Base32: upper case, no spaces, no padding. */
  secretText: string;
  algorithm: Algorithm;
  digits: number;
  period: number;
  issuer: string;
  account: string;
  fromLink: boolean;
};

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const MIN_SECRET_BYTES = 10;
const MAX_SECRET_CHARS = 1024;

/** RFC 4648 Base32, as authenticator apps write it: any case, spaces and hyphens ignored. */
export function base32Decode(input: string): Uint8Array<ArrayBuffer> {
  const cleaned = input.replace(/[\s-]/g, '').toUpperCase();
  const firstPad = cleaned.indexOf('=');
  if (firstPad >= 0 && /[^=]/.test(cleaned.slice(firstPad))) throw new ToolError(s.badPadding);
  const body = firstPad >= 0 ? cleaned.slice(0, firstPad) : cleaned;
  if (body.length > MAX_SECRET_CHARS) throw new ToolError(s.secretTooLong);
  const out = new Uint8Array(Math.floor((body.length * 5) / 8));
  let buffer = 0;
  let bits = 0;
  let index = 0;
  for (const ch of body) {
    const value = ALPHABET.indexOf(ch);
    if (value < 0) throw new ToolError(s.notBase32(ch));
    buffer = ((buffer << 5) | value) & 0xffff;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      out[index++] = (buffer >> bits) & 0xff;
    }
  }
  return out;
}

export function base32Encode(bytes: Uint8Array): string {
  let out = '';
  let buffer = 0;
  let bits = 0;
  for (const byte of bytes) {
    buffer = ((buffer << 8) | byte) & 0xffff;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += ALPHABET[(buffer >> bits) & 31];
    }
  }
  if (bits > 0) out += ALPHABET[(buffer << (5 - bits)) & 31];
  return out;
}

/** A new 160-bit secret, the size RFC 4226 recommends for HMAC-SHA1. */
export function randomSecret(
  fill: (bytes: Uint8Array<ArrayBuffer>) => void = (b) => crypto.getRandomValues(b),
): string {
  const bytes = new Uint8Array(20);
  fill(bytes);
  return base32Encode(bytes);
}

export type ParsedLink = {
  secret: string;
  issuer: string;
  account: string;
  algorithm: Algorithm;
  digits: number;
  period: number;
};

function decodeComponent(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** Reads an otpauth:// link in the Key Uri Format that authenticator apps use. */
export function parseOtpauth(link: string): ParsedLink {
  const match = /^otpauth:\/\/([a-z]+)\/([^?#]*)(?:\?([^#]*))?/i.exec(link.trim());
  if (!match) throw new ToolError(s.badLink);
  const type = (match[1] ?? '').toLowerCase();
  if (type === 'hotp') throw new ToolError(s.hotpLink);
  if (type !== 'totp') throw new ToolError(s.badLink);
  const label = decodeComponent(match[2] ?? '');
  const params = new URLSearchParams(match[3] ?? '');
  const secret = params.get('secret');
  if (!secret) throw new ToolError(s.linkNoSecret);
  const colon = label.indexOf(':');
  const labelIssuer = colon >= 0 ? label.slice(0, colon).trim() : '';
  const account = (colon >= 0 ? label.slice(colon + 1) : label).trim();

  const algorithmText = (params.get('algorithm') ?? 'SHA1').toUpperCase().replace('-', '');
  if (algorithmText !== 'SHA1' && algorithmText !== 'SHA256' && algorithmText !== 'SHA512') {
    throw new ToolError(s.badAlgorithm(params.get('algorithm') ?? ''));
  }
  const digitsText = params.get('digits') ?? '6';
  if (!/^[678]$/.test(digitsText)) throw new ToolError(s.badDigits(digitsText));
  const periodText = params.get('period') ?? '30';
  const period = Number(periodText);
  if (!/^\d+$/.test(periodText) || period < 1 || period > 300) {
    throw new ToolError(s.badPeriod(periodText));
  }
  return {
    secret,
    issuer: (params.get('issuer') ?? labelIssuer).trim(),
    account,
    algorithm: algorithmText,
    digits: Number(digitsText),
    period,
  };
}

/** Turns the form into a configuration, taking a pasted link's settings over the fields'. */
export function resolveConfig(values: Options): TotpConfig | null {
  const raw = values.secret.trim();
  if (!raw) return null;
  const fromLink = /^otpauth:/i.test(raw);
  const parsed: ParsedLink = fromLink
    ? parseOtpauth(raw)
    : {
        secret: raw,
        issuer: values.issuer.trim(),
        account: values.account.trim(),
        algorithm: values.algorithm,
        digits: Number(values.digits),
        period: values.period,
      };
  const secret = base32Decode(parsed.secret);
  if (secret.length < MIN_SECRET_BYTES) throw new ToolError(s.secretTooShort);
  return { ...parsed, secret, secretText: base32Encode(secret), fromLink };
}

/** The otpauth:// link an authenticator app reads from a setup QR code. */
export function buildOtpauth(config: TotpConfig): string {
  const label = config.issuer ? `${config.issuer}:${config.account}` : config.account;
  const params = new URLSearchParams({ secret: config.secretText });
  if (config.issuer) params.set('issuer', config.issuer);
  if (config.algorithm !== 'SHA1') params.set('algorithm', config.algorithm);
  if (config.digits !== 6) params.set('digits', String(config.digits));
  if (config.period !== 30) params.set('period', String(config.period));
  // Authenticator apps expect %20 for spaces, not the "+" URLSearchParams writes.
  return code`otpauth://totp/${encodeURIComponent(label)}?${params.toString().replace(/\+/g, '%20')}`;
}

const HASH: Record<Algorithm, string> = { SHA1: 'SHA-1', SHA256: 'SHA-256', SHA512: 'SHA-512' };

/** RFC 4226 HOTP: the code for one counter value. */
export async function hotp(
  secret: Uint8Array<ArrayBuffer>,
  counter: number,
  algorithm: Algorithm,
  digits: number,
): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new ToolError(s.noCrypto);
  const message = new Uint8Array(8);
  const view = new DataView(message.buffer);
  view.setUint32(0, Math.floor(counter / 2 ** 32));
  view.setUint32(4, counter >>> 0);
  const key = await subtle.importKey(
    'raw',
    secret,
    { name: 'HMAC', hash: HASH[algorithm] },
    false,
    ['sign'],
  );
  const mac = new Uint8Array(await subtle.sign('HMAC', key, message));
  const offset = (mac[mac.length - 1] ?? 0) & 0x0f;
  const binary =
    (((mac[offset] ?? 0) & 0x7f) << 24) |
    ((mac[offset + 1] ?? 0) << 16) |
    ((mac[offset + 2] ?? 0) << 8) |
    (mac[offset + 3] ?? 0);
  return String(binary % 10 ** digits).padStart(digits, '0');
}

export type TotpState = { code: string; next: string; secondsLeft: number; counter: number };

/** RFC 6238 TOTP at a moment in time, with the following code and the seconds until it. */
export async function totpAt(config: TotpConfig, nowMs: number): Promise<TotpState> {
  const seconds = Math.floor(nowMs / 1000);
  const counter = Math.floor(seconds / config.period);
  const [current, next] = await Promise.all([
    hotp(config.secret, counter, config.algorithm, config.digits),
    hotp(config.secret, counter + 1, config.algorithm, config.digits),
  ]);
  return {
    code: current,
    next,
    secondsLeft: config.period - (seconds % config.period),
    counter,
  };
}

/** "123456" -> "123 456"; seven and eight digits split 3-4 and 4-4, as apps show them. */
export function groupCode(value: string): string {
  const cut = value.length === 6 ? 3 : value.length - 4;
  return `${value.slice(0, cut)} ${value.slice(cut)}`;
}
