import {
  IPV6_BITS,
  IPV6_MAX,
  formatIpv6,
  formatIpv6Expanded,
  ipv6ReverseName,
  parseIpv6,
} from '@/engines/ip-address';
import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutRow, ReadoutSection } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export type Ipv6Kind =
  | 'unspecified'
  | 'loopback'
  | 'mapped'
  | 'nat64'
  | 'discard'
  | 'teredo'
  | 'documentation'
  | '6to4'
  | 'uniqueLocal'
  | 'linkLocal'
  | 'multicast'
  | 'global'
  | 'reserved';

// From the IANA IPv6 Special-Purpose Address Registry and the IPv6 address space registry.
// Checked in order, so the more specific blocks come first.
const SPECIAL: readonly [string, number, Ipv6Kind][] = [
  ['::', 128, 'unspecified'],
  ['::1', 128, 'loopback'],
  ['::ffff:0:0', 96, 'mapped'],
  ['64:ff9b::', 96, 'nat64'],
  ['64:ff9b:1::', 48, 'nat64'],
  ['100::', 64, 'discard'],
  ['2001:db8::', 32, 'documentation'],
  ['3fff::', 20, 'documentation'],
  ['2001::', 32, 'teredo'],
  ['2002::', 16, '6to4'],
  ['fc00::', 7, 'uniqueLocal'],
  ['fe80::', 10, 'linkLocal'],
  ['ff00::', 8, 'multicast'],
  ['2000::', 3, 'global'],
];

const LABELS: Record<Ipv6Kind, string> = {
  unspecified: s.typeUnspecified,
  loopback: s.typeLoopback,
  mapped: s.typeMapped,
  nat64: s.typeNat64,
  discard: s.typeDiscard,
  teredo: s.typeTeredo,
  documentation: s.typeDocumentation,
  '6to4': s.type6to4,
  uniqueLocal: s.typeUniqueLocal,
  linkLocal: s.typeLinkLocal,
  multicast: s.typeMulticast,
  global: s.typeGlobal,
  reserved: s.typeReserved,
};

export function prefixMask(prefix: number): bigint {
  const hostBits = IPV6_BITS - BigInt(prefix);
  return IPV6_MAX ^ ((1n << hostBits) - 1n);
}

export function classifyIpv6(value: bigint): Ipv6Kind {
  for (const [start, prefix, kind] of SPECIAL) {
    if ((value & prefixMask(prefix)) === parseIpv6(start).value) return kind;
  }
  return 'reserved';
}

export type Ipv6Range = { network: bigint; last: bigint; size: bigint };

export function ipv6Range(value: bigint, prefix: number): Ipv6Range {
  const network = value & prefixMask(prefix);
  const size = 1n << (IPV6_BITS - BigInt(prefix));
  return { network, last: network + size - 1n, size };
}

function readPrefix(text: string): number {
  if (!/^\d{1,3}$/.test(text) || Number(text) > 128) throw new ToolError(s.badPrefix(text));
  return Number(text);
}

const group = (value: bigint) => value.toLocaleString('en-US');

export function calculate(inputs: Inputs): Readout {
  const [addressText = '', prefixText, ...extra] = inputs.address.split('/');
  if (extra.length > 0) throw new ToolError(s.badPrefix(extra.join('/')));
  const { value, zone } = parseIpv6(addressText);
  const prefix = prefixText === undefined ? null : readPrefix(prefixText.trim());
  const compressed = formatIpv6(value);
  const type = LABELS[classifyIpv6(value)];

  const addressRows: ReadoutRow[] = [
    { label: s.compressed, value: compressed, mono: true, copy: true },
    { label: s.expanded, value: formatIpv6Expanded(value), mono: true, copy: true },
    ...(zone ? [{ label: s.zone, value: zone, mono: true }] : []),
    { label: s.addressType, value: type },
    { label: s.reverse, value: ipv6ReverseName(value), mono: true, copy: true },
    { label: s.integer, value: value.toString(), mono: true, copy: true },
  ];

  const sections: ReadoutSection[] = [{ kind: 'rows', title: s.addressTitle, rows: addressRows }];
  if (prefix === null) {
    sections.push({ kind: 'note', tone: 'info', text: s.noPrefix });
  } else {
    const range = ipv6Range(value, prefix);
    const network = `${formatIpv6(range.network, { mixed: false })}/${prefix}`;
    const prefixRows: ReadoutRow[] = [
      { label: s.prefixLength, value: `/${prefix}`, mono: true },
      { label: s.network, value: network, mono: true, copy: true },
      {
        label: s.first,
        value: formatIpv6(range.network, { mixed: false }),
        mono: true,
        copy: true,
      },
      { label: s.last, value: formatIpv6(range.last, { mixed: false }), mono: true, copy: true },
      { label: s.addresses, value: s.power(128 - prefix, group(range.size)), mono: true },
    ];
    if (prefix <= 64) {
      const subnets = 1n << BigInt(64 - prefix);
      prefixRows.push({
        label: s.subnets64,
        value: s.power(64 - prefix, group(subnets)),
        mono: true,
      });
    }
    sections.push({ kind: 'rows', title: s.prefixTitle, rows: prefixRows });
    if (range.network !== value && prefix < 128) {
      sections.push({ kind: 'note', tone: 'info', text: s.hostBits(network) });
    }
  }

  return { summary: { tone: 'ok', text: s.summary(compressed, type) }, sections };
}
