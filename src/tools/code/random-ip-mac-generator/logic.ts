import {
  IPV4_SPACE,
  blockSize,
  classifyIpv4,
  formatIpv4,
  formatIpv6,
  formatIpv6Expanded,
  networkOf,
  parseIpv4,
  parseIpv4Cidr,
  parseIpv6,
} from '@/engines/ip-address';
import { randomBytes, secureRandomInt, type RandomInt } from '@/engines/secure-random';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import type { Options } from './options';
import { s } from './strings';

/** Where randomness comes from; injectable so tests are deterministic. */
export type RandomSource = {
  /** A uniform integer in [0, maxExclusive), maxExclusive at most 2^32. */
  int: RandomInt;
  /** `count` uniformly random bytes. */
  bytes: (count: number) => Uint8Array;
};

export const secureSource: RandomSource = { int: secureRandomInt, bytes: randomBytes };

// ---------------------------------------------------------------- IPv4

const TEN = parseIpv4('10.0.0.0');
const ONE_SEVEN_TWO = parseIpv4('172.16.0.0');
const ONE_NINE_TWO = parseIpv4('192.168.0.0');
const PRIVATE_SIZES = [2 ** 24, 2 ** 20, 2 ** 16] as const;
const PRIVATE_TOTAL = PRIVATE_SIZES[0] + PRIVATE_SIZES[1] + PRIVATE_SIZES[2];
const DOCUMENTATION_V4 = [
  parseIpv4('192.0.2.0'),
  parseIpv4('198.51.100.0'),
  parseIpv4('203.0.113.0'),
] as const;

// About 86% of the address space is public, so a run of this many misses
// only happens if the random source is broken.
const MAX_DRAWS = 10_000;

/** A private address, uniform over the union of 10/8, 172.16/12 and 192.168/16. */
export function randomPrivateIpv4(random: RandomSource = secureSource): number {
  let draw = random.int(PRIVATE_TOTAL);
  if (draw < PRIVATE_SIZES[0]) return TEN + draw;
  draw -= PRIVATE_SIZES[0];
  if (draw < PRIVATE_SIZES[1]) return ONE_SEVEN_TWO + draw;
  return ONE_NINE_TWO + (draw - PRIVATE_SIZES[1]);
}

/** An address from the three RFC 5737 documentation blocks, uniform over all 768. */
export function randomDocumentationIpv4(random: RandomSource = secureSource): number {
  const draw = random.int(768);
  return (DOCUMENTATION_V4[Math.floor(draw / 256)] ?? DOCUMENTATION_V4[0]) + (draw % 256);
}

/** A uniformly random address that is in no special-purpose block. */
export function randomPublicIpv4(random: RandomSource = secureSource): number {
  for (let tries = 0; tries < MAX_DRAWS; tries += 1) {
    const value = random.int(IPV4_SPACE);
    if (classifyIpv4(value).kind === 'public') return value;
  }
  throw new Error('The random source never produced a public address');
}

/**
 * A uniformly random address in the block `network/prefix`. With `usableOnly`,
 * blocks of four or more addresses lose their network and broadcast addresses.
 */
export function randomIpv4InBlock(
  network: number,
  prefix: number,
  usableOnly: boolean,
  random: RandomSource = secureSource,
): number {
  const base = networkOf(network, prefix);
  const size = blockSize(prefix);
  if (usableOnly && size >= 4) return base + 1 + random.int(size - 2);
  return base + random.int(size);
}

// ---------------------------------------------------------------- IPv6

export type Ipv6Cidr = { address: bigint; prefix: number };

const IPV6_ALL = (1n << 128n) - 1n;

/** Reads "2001:db8::/32". The prefix length is required. */
export function parseIpv6Cidr(text: string): Ipv6Cidr {
  const trimmed = text.trim();
  if (trimmed === '') throw new ToolError(s.emptyIpv6Cidr);
  const slash = trimmed.lastIndexOf('/');
  if (slash === -1) {
    parseIpv6(trimmed);
    throw new ToolError(s.missingIpv6Prefix);
  }
  const suffix = trimmed.slice(slash + 1).trim();
  const address = parseIpv6(trimmed.slice(0, slash)).value;
  if (!/^\d{1,3}$/.test(suffix) || Number(suffix) > 128) {
    throw new ToolError(s.badIpv6Prefix(suffix));
  }
  return { address, prefix: Number(suffix) };
}

function ipv6Mask(prefix: number): bigint {
  if (prefix <= 0) return 0n;
  return (IPV6_ALL << BigInt(128 - prefix)) & IPV6_ALL;
}

function bytesToBigint(bytes: Uint8Array): bigint {
  let value = 0n;
  for (const byte of bytes) value = (value << 8n) | BigInt(byte);
  return value;
}

/** A uniformly random address in `network/prefix`: the prefix bits kept, the rest random. */
export function randomIpv6InBlock(
  network: bigint,
  prefix: number,
  random: RandomSource = secureSource,
): bigint {
  const mask = ipv6Mask(prefix);
  const bits = bytesToBigint(random.bytes(16).subarray(0, 16));
  return (network & mask) | (bits & ~mask & IPV6_ALL);
}

const IPV6_BLOCKS = {
  global: { address: parseIpv6('2000::').value, prefix: 3 },
  uniqueLocal: { address: parseIpv6('fd00::').value, prefix: 8 },
  documentation: { address: parseIpv6('2001:db8::').value, prefix: 32 },
} as const satisfies Record<string, Ipv6Cidr>;

// ---------------------------------------------------------------- MAC

export type MacType = Options['macType'];
export type MacStyle = Options['macStyle'];

/**
 * Six random bytes, made unicast (the I/G bit, bit 0 of the first byte, clear).
 * `local` also sets the U/L bit (bit 1), marking the address as locally administered,
 * which no manufacturer-assigned address carries.
 */
export function randomMacBytes(type: MacType, random: RandomSource = secureSource): Uint8Array {
  const bytes = Uint8Array.from(random.bytes(6).subarray(0, 6));
  const first = bytes[0] ?? 0;
  bytes[0] = type === 'local' ? (first & 0xfc) | 0x02 : first & 0xfe;
  return bytes;
}

export function formatMac(bytes: Uint8Array, style: MacStyle, uppercase: boolean): string {
  const pairs = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0'));
  let text: string;
  switch (style) {
    case 'colon':
      text = pairs.join(':');
      break;
    case 'hyphen':
      text = pairs.join('-');
      break;
    case 'dot':
      text = [0, 2, 4].map((start) => pairs.slice(start, start + 2).join('')).join('.');
      break;
    case 'bare':
      text = pairs.join('');
      break;
  }
  return uppercase ? text.toUpperCase() : text;
}

// ---------------------------------------------------------------- Tool

function withPrefix(address: string, prefix: number, append: boolean): string {
  return append ? code`${address}/${prefix}` : address;
}

function generateIpv4(options: Options, random: RandomSource): string {
  switch (options.ipv4Scope) {
    case 'any':
      return formatIpv4(random.int(IPV4_SPACE));
    case 'public':
      return formatIpv4(randomPublicIpv4(random));
    case 'private':
      return formatIpv4(randomPrivateIpv4(random));
    case 'documentation':
      return formatIpv4(randomDocumentationIpv4(random));
    case 'cidr': {
      if (options.ipv4Cidr.trim() === '') throw new ToolError(s.emptyCidr);
      const { address, prefix } = parseIpv4Cidr(options.ipv4Cidr);
      const value = randomIpv4InBlock(address, prefix, options.usableOnly, random);
      return withPrefix(formatIpv4(value), prefix, options.appendPrefix);
    }
  }
}

function generateIpv6(options: Options, random: RandomSource): string {
  const block =
    options.ipv6Scope === 'cidr' ? parseIpv6Cidr(options.ipv6Cidr) : IPV6_BLOCKS[options.ipv6Scope];
  const value = randomIpv6InBlock(block.address, block.prefix, random);
  let text =
    options.ipv6Style === 'expanded'
      ? formatIpv6Expanded(value)
      : formatIpv6(value, { mixed: false });
  if (options.uppercase) text = text.toUpperCase();
  return withPrefix(text, block.prefix, options.ipv6Scope === 'cidr' && options.appendPrefix);
}

/** One random address of the kind and range the options describe. */
export function generateAddress(options: Options, random: RandomSource = secureSource): string {
  switch (options.kind) {
    case 'ipv4':
      return generateIpv4(options, random);
    case 'ipv6':
      return generateIpv6(options, random);
    case 'mac':
      return formatMac(
        randomMacBytes(options.macType, random),
        options.macStyle,
        options.uppercase,
      );
  }
}
