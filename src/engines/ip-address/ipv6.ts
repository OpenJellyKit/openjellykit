import { ToolError } from '@/lib/errors';
import { parseIpv4 } from './ipv4';
import { s } from './strings';

export const IPV6_BITS = 128n;
export const IPV6_MAX = (1n << IPV6_BITS) - 1n;

export type ParsedIpv6 = {
  value: bigint;
  /** The zone index after "%", as in fe80::1%eth0, or null. */
  zone: string | null;
};

const HEX_GROUP = /^[0-9a-fA-F]{1,4}$/;
const ZONE = /^[0-9A-Za-z._~-]{1,64}$/;

function readGroups(text: string): number[] {
  if (text === '') return [];
  const parts = text.split(':');
  const groups: number[] = [];
  parts.forEach((part, index) => {
    if (part.includes('.') && index === parts.length - 1) {
      const v4 = parseIpv4(part);
      groups.push(Math.floor(v4 / 65536), v4 % 65536);
      return;
    }
    if (!HEX_GROUP.test(part)) throw new ToolError(s.badGroup(part));
    groups.push(parseInt(part, 16));
  });
  return groups;
}

/**
 * Reads an IPv6 address in any of its textual forms (RFC 4291 section 2.2):
 * full, compressed with ::, with a trailing dotted IPv4 part, optionally in
 * [brackets] and with a %zone.
 */
export function parseIpv6(text: string): ParsedIpv6 {
  let rest = text.trim();
  if (rest === '') throw new ToolError(s.emptyIpv6);
  if (rest.startsWith('[') && rest.endsWith(']')) rest = rest.slice(1, -1);

  let zone: string | null = null;
  const percent = rest.indexOf('%');
  if (percent !== -1) {
    zone = rest.slice(percent + 1);
    rest = rest.slice(0, percent);
    if (!ZONE.test(zone)) throw new ToolError(s.badZone(zone));
  }
  if (!rest.includes(':')) throw new ToolError(s.notIpv6(text.trim()));

  const halves = rest.split('::');
  if (halves.length > 2) throw new ToolError(s.doubleColonTwice);

  let groups: number[];
  if (halves.length === 2) {
    const [head = '', tail = ''] = halves;
    if (head.startsWith(':') || tail.endsWith(':')) throw new ToolError(s.strayColon);
    if (head.endsWith(':') || tail.startsWith(':')) throw new ToolError(s.notIpv6(text.trim()));
    // A dotted IPv4 part may only end the address, never precede the ::.
    if (head.includes('.')) throw new ToolError(s.notIpv6(text.trim()));
    const left = readGroups(head);
    const right = readGroups(tail);
    // "::" stands for at least one group of zeros.
    if (left.length + right.length > 7) throw new ToolError(s.tooManyGroups);
    groups = [...left, ...new Array<number>(8 - left.length - right.length).fill(0), ...right];
  } else {
    if (rest.startsWith(':') || rest.endsWith(':')) throw new ToolError(s.strayColon);
    groups = readGroups(rest);
    if (groups.length > 8) throw new ToolError(s.tooManyGroups);
    if (groups.length < 8) throw new ToolError(s.tooFewGroups);
  }

  let value = 0n;
  for (const group of groups) value = (value << 16n) | BigInt(group);
  return { value, zone };
}

export function ipv6Groups(value: bigint): number[] {
  const groups: number[] = [];
  for (let index = 7; index >= 0; index -= 1) {
    groups.push(Number((value >> BigInt(index * 16)) & 0xffffn));
  }
  return groups;
}

/** All eight groups, four digits each: 2001:0db8:0000:…. */
export function formatIpv6Expanded(value: bigint): string {
  return ipv6Groups(value)
    .map((group) => group.toString(16).padStart(4, '0'))
    .join(':');
}

const MAPPED_PREFIX = 0xffffn << 32n;

/** True for ::ffff:0:0/96, the IPv4-mapped addresses. */
export function isIpv4Mapped(value: bigint): boolean {
  return value >> 32n === 0xffffn;
}

export function ipv4ToMapped(ipv4: number): bigint {
  return MAPPED_PREFIX | BigInt(ipv4);
}

/**
 * The canonical text form of RFC 5952: lower case, no leading zeros, the
 * longest run of two or more zero groups (the first, on a tie) written as ::,
 * and IPv4-mapped addresses in mixed notation unless `mixed` is false.
 */
export function formatIpv6(value: bigint, { mixed = true }: { mixed?: boolean } = {}): string {
  const groups = ipv6Groups(value);
  if (mixed && isIpv4Mapped(value)) {
    const v4 = Number(value & 0xffffffffn);
    const dotted = [24, 16, 8, 0].map((shift) => Math.floor(v4 / 2 ** shift) % 256).join('.');
    return `::ffff:${dotted}`;
  }
  let bestStart = -1;
  let bestLength = 0;
  let runStart = -1;
  for (let index = 0; index <= 8; index += 1) {
    if (index < 8 && groups[index] === 0) {
      if (runStart === -1) runStart = index;
      continue;
    }
    if (runStart !== -1) {
      const length = index - runStart;
      if (length > bestLength) {
        bestStart = runStart;
        bestLength = length;
      }
      runStart = -1;
    }
  }
  const text = groups.map((group) => group.toString(16));
  if (bestLength < 2) return text.join(':');
  const head = text.slice(0, bestStart).join(':');
  const tail = text.slice(bestStart + bestLength).join(':');
  return `${head}::${tail}`;
}

/** The ip6.arpa name a PTR record for this address lives under: one label per nibble, reversed. */
export function ipv6ReverseName(value: bigint): string {
  const nibbles = value.toString(16).padStart(32, '0').split('').reverse();
  return `${nibbles.join('.')}.ip6.arpa`;
}
