import { ToolError } from '@/lib/errors';
import { s } from './strings';

/** 2^32: the number of IPv4 addresses. Addresses are plain numbers from 0 to 2^32 - 1. */
export const IPV4_SPACE = 2 ** 32;

const DOTTED = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/;

/** Reads strict dotted-decimal notation. Leading zeros are refused: some parsers read them as octal. */
export function parseIpv4(text: string): number {
  const trimmed = text.trim();
  if (trimmed === '') throw new ToolError(s.emptyIpv4);
  const match = DOTTED.exec(trimmed);
  if (!match) throw new ToolError(s.notIpv4(trimmed));
  let value = 0;
  for (const part of match.slice(1, 5)) {
    const octet = part ?? '';
    if (octet.length > 1 && octet.startsWith('0')) throw new ToolError(s.leadingZero(octet));
    const number = Number(octet);
    if (octet.length > 3 || number > 255) throw new ToolError(s.octetTooLarge(octet));
    value = value * 256 + number;
  }
  return value;
}

export function octets(value: number): [number, number, number, number] {
  return [
    Math.floor(value / 2 ** 24) % 256,
    Math.floor(value / 2 ** 16) % 256,
    Math.floor(value / 2 ** 8) % 256,
    value % 256,
  ];
}

export function formatIpv4(value: number): string {
  return octets(value).join('.');
}

export function formatIpv4Hex(value: number): string {
  return `0x${value.toString(16).toUpperCase().padStart(8, '0')}`;
}

export function formatIpv4Binary(value: number): string {
  return octets(value)
    .map((octet) => octet.toString(2).padStart(8, '0'))
    .join('.');
}

/** The in-addr.arpa name a PTR record for this address lives under. */
export function ipv4ReverseName(value: number): string {
  return `${octets(value).reverse().join('.')}.in-addr.arpa`;
}

/** Number of addresses in a block of this prefix length. */
export function blockSize(prefix: number): number {
  return 2 ** (32 - prefix);
}

export function prefixMask(prefix: number): number {
  return IPV4_SPACE - blockSize(prefix);
}

/** The prefix length of a contiguous netmask, or null if the mask is not contiguous. */
export function prefixFromMask(mask: number): number | null {
  const hostPart = IPV4_SPACE - 1 - mask;
  const size = hostPart + 1;
  // A contiguous mask leaves a host part of the form 2^n - 1.
  if (!Number.isInteger(Math.log2(size))) return null;
  return 32 - Math.log2(size);
}

/** The first address of the block of this prefix that contains `value`. */
export function networkOf(value: number, prefix: number): number {
  const size = blockSize(prefix);
  return value - (value % size);
}

export type Ipv4Cidr = { address: number; prefix: number };

/**
 * Reads "a.b.c.d/24", "a.b.c.d/255.255.255.0" or "a.b.c.d 255.255.255.0".
 * Without a prefix, `fallbackPrefix` is used, or an error explains what is missing.
 */
export function parseIpv4Cidr(text: string, fallbackPrefix?: number): Ipv4Cidr {
  const trimmed = text.trim();
  if (trimmed === '') throw new ToolError(s.emptyCidr);
  const parts = trimmed.split(/\s*\/\s*|\s+/);
  if (parts.length > 2) throw new ToolError(s.notIpv4(trimmed));
  const address = parseIpv4(parts[0] ?? '');
  const suffix = parts[1];
  if (suffix === undefined || suffix === '') {
    if (fallbackPrefix === undefined) throw new ToolError(s.missingPrefix);
    return { address, prefix: fallbackPrefix };
  }
  if (suffix.includes('.')) {
    const mask = parseIpv4(suffix);
    const prefix = prefixFromMask(mask);
    if (prefix === null) throw new ToolError(s.badMask(suffix));
    return { address, prefix };
  }
  if (!/^\d{1,2}$/.test(suffix) || Number(suffix) > 32) throw new ToolError(s.badPrefix(suffix));
  return { address, prefix: Number(suffix) };
}

export type Ipv4Block = {
  network: number;
  broadcast: number;
  prefix: number;
  mask: number;
  wildcard: number;
  size: number;
  firstHost: number;
  lastHost: number;
  /** Addresses that can be given to hosts: /31 links use both (RFC 3021), /32 is one host. */
  usable: number;
};

export function ipv4Block(address: number, prefix: number): Ipv4Block {
  const size = blockSize(prefix);
  const network = networkOf(address, prefix);
  const broadcast = network + size - 1;
  const mask = prefixMask(prefix);
  const pointToPoint = prefix >= 31;
  return {
    network,
    broadcast,
    prefix,
    mask,
    wildcard: IPV4_SPACE - 1 - mask,
    size,
    firstHost: pointToPoint ? network : network + 1,
    lastHost: pointToPoint ? broadcast : broadcast - 1,
    usable: pointToPoint ? size : size - 2,
  };
}

/** The fewest CIDR blocks that together cover exactly start..end, in order. */
export function rangeToCidrs(start: number, end: number): Ipv4Cidr[] {
  const blocks: Ipv4Cidr[] = [];
  let current = start;
  while (current <= end) {
    // The largest block that may start here is limited by the address's alignment…
    let size = current === 0 ? IPV4_SPACE : (current & -current) >>> 0;
    // …and by how much of the range is left.
    while (size > end - current + 1) size /= 2;
    blocks.push({ address: current, prefix: 32 - Math.log2(size) });
    current += size;
  }
  return blocks;
}

export type Ipv4Split = {
  /** How many subnets of `newPrefix` fit in the network. */
  available: number;
  /** The first `limit` of them, as network addresses. */
  networks: number[];
};

/** The subnets of `newPrefix` inside network/prefix, of which the first `limit` are listed. */
export function splitIpv4(
  network: number,
  prefix: number,
  newPrefix: number,
  limit: number,
): Ipv4Split {
  const available = 2 ** (newPrefix - prefix);
  const size = blockSize(newPrefix);
  const base = networkOf(network, prefix);
  const networks: number[] = [];
  for (let index = 0; index < Math.min(available, limit); index += 1) {
    networks.push(base + index * size);
  }
  return { available, networks };
}

export type Ipv4Kind =
  | 'thisNetwork'
  | 'private'
  | 'shared'
  | 'loopback'
  | 'linkLocal'
  | 'protocol'
  | 'documentation'
  | 'benchmarking'
  | 'multicast'
  | 'broadcast'
  | 'reserved'
  | 'public';

// Special-purpose blocks from the IANA IPv4 Special-Purpose Address Registry (RFC 6890 and updates).
const SPECIAL: readonly [string, number, Ipv4Kind][] = [
  ['255.255.255.255', 32, 'broadcast'],
  ['0.0.0.0', 8, 'thisNetwork'],
  ['10.0.0.0', 8, 'private'],
  ['100.64.0.0', 10, 'shared'],
  ['127.0.0.0', 8, 'loopback'],
  ['169.254.0.0', 16, 'linkLocal'],
  ['172.16.0.0', 12, 'private'],
  ['192.0.0.0', 24, 'protocol'],
  ['192.0.2.0', 24, 'documentation'],
  ['192.168.0.0', 16, 'private'],
  ['198.18.0.0', 15, 'benchmarking'],
  ['198.51.100.0', 24, 'documentation'],
  ['203.0.113.0', 24, 'documentation'],
  ['224.0.0.0', 4, 'multicast'],
  ['240.0.0.0', 4, 'reserved'],
];

export type Ipv4Classification = { kind: Ipv4Kind; block: string | null };

export function classifyIpv4(value: number): Ipv4Classification {
  for (const [start, prefix, kind] of SPECIAL) {
    if (networkOf(value, prefix) === parseIpv4(start)) return { kind, block: `${start}/${prefix}` };
  }
  return { kind: 'public', block: null };
}

const KIND_LABELS: Record<Ipv4Kind, string> = {
  thisNetwork: s.typeThisNetwork,
  private: s.typePrivate,
  shared: s.typeShared,
  loopback: s.typeLoopback,
  linkLocal: s.typeLinkLocal,
  protocol: s.typeProtocol,
  documentation: s.typeDocumentation,
  benchmarking: s.typeBenchmarking,
  multicast: s.typeMulticast,
  broadcast: s.typeBroadcast,
  reserved: s.typeReserved,
  public: s.typePublic,
};

export function ipv4KindLabel(kind: Ipv4Kind): string {
  return KIND_LABELS[kind];
}
