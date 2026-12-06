import {
  IPV4_SPACE,
  classifyIpv4,
  formatIpv4,
  formatIpv4Binary,
  ipv4Block,
  ipv4KindLabel,
  parseIpv4Cidr,
} from '@/engines/ip-address';
import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export function calculate(inputs: Inputs): Readout {
  const { address, prefix } = parseIpv4Cidr(inputs.address);
  const block = ipv4Block(address, prefix);
  const type = classifyIpv4(address);
  const cidr = `${formatIpv4(block.network)}/${prefix}`;
  const previous = block.network - block.size;
  const next = block.network + block.size;

  const notes: ReadoutSection[] = [];
  if (prefix === 32) notes.push({ kind: 'note', tone: 'info', text: s.singleHost });
  if (prefix === 31) notes.push({ kind: 'note', tone: 'info', text: s.pointToPoint });
  if (prefix < 31 && address === block.network) {
    notes.push({ kind: 'note', tone: 'warn', text: s.isNetwork });
  }
  if (prefix < 31 && address === block.broadcast) {
    notes.push({ kind: 'note', tone: 'warn', text: s.isBroadcast });
  }
  if (type.block) {
    notes.push({
      kind: 'note',
      tone: 'info',
      text: s.specialBlock(ipv4KindLabel(type.kind), type.block),
    });
  }

  return {
    summary: { tone: 'ok', text: s.summary(cidr, s.hosts(block.usable)) },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.usableHosts, value: formatNumber(block.usable, 0) },
          { label: s.totalAddresses, value: formatNumber(block.size, 0) },
          { label: s.prefixLength, value: `/${prefix}` },
        ],
      },
      {
        kind: 'rows',
        title: s.details,
        rows: [
          { label: s.addressRow, value: formatIpv4(address), mono: true },
          { label: s.networkAddress, value: cidr, mono: true, copy: true },
          { label: s.broadcastAddress, value: formatIpv4(block.broadcast), mono: true, copy: true },
          { label: s.netmask, value: formatIpv4(block.mask), mono: true, copy: true },
          { label: s.wildcard, value: formatIpv4(block.wildcard), mono: true, copy: true },
          { label: s.firstHost, value: formatIpv4(block.firstHost), mono: true, copy: true },
          { label: s.lastHost, value: formatIpv4(block.lastHost), mono: true, copy: true },
          { label: s.addressType, value: ipv4KindLabel(type.kind) },
          {
            label: s.previousNetwork,
            value: previous >= 0 ? `${formatIpv4(previous)}/${prefix}` : s.none,
            mono: previous >= 0,
          },
          {
            label: s.nextNetwork,
            value: next < IPV4_SPACE ? `${formatIpv4(next)}/${prefix}` : s.none,
            mono: next < IPV4_SPACE,
          },
        ],
      },
      ...notes,
      {
        kind: 'rows',
        title: s.binary,
        rows: [
          { label: s.addressRow, value: formatIpv4Binary(address), mono: true },
          { label: s.netmask, value: formatIpv4Binary(block.mask), mono: true },
          { label: s.networkAddress, value: formatIpv4Binary(block.network), mono: true },
        ],
      },
    ],
  };
}
