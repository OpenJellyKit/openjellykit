import {
  blockSize,
  formatIpv4,
  ipv4Block,
  networkOf,
  parseIpv4Cidr,
  splitIpv4,
} from '@/engines/ip-address';
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Readout, ReadoutSection } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

/** Rows past this are summarised: a /8 split into /30s is four million subnets. */
export const LIST_LIMIT = 1024;

export type Split = {
  network: string;
  /** The network address differs from what was typed: host bits were cleared. */
  normalised: boolean;
  newPrefix: number;
  /** How many subnets were asked for (by count) or fit (by prefix). */
  count: number;
  /** Subnets of the same size left over when the count is not a power of two. */
  unused: number;
  firstUnused: string | null;
  subnets: { cidr: string; first: string; last: string; broadcast: string; usable: number }[];
};

function chooseNewPrefix(inputs: Inputs, prefix: number, network: string): number {
  if (inputs.by === 'prefix') {
    const next = inputs.newPrefix;
    if (!Number.isInteger(next) || next < 0 || next > 32) throw new ToolError(s.prefixNotWhole);
    if (next < prefix) throw new ToolError(s.prefixTooShort(next, network));
    return next;
  }
  const count = inputs.count;
  if (!Number.isFinite(count)) throw new ToolError(s.countNotWhole);
  if (count < 1) throw new ToolError(s.countTooSmall);
  if (!Number.isInteger(count)) throw new ToolError(s.countNotWhole);
  const most = blockSize(prefix);
  if (count > most) {
    throw new ToolError(s.countTooLarge(formatNumber(count, 0), network, formatNumber(most, 0)));
  }
  let bits = 0;
  while (2 ** bits < count) bits += 1;
  return prefix + bits;
}

export function splitNetwork(inputs: Inputs): Split {
  const { address, prefix } = parseIpv4Cidr(inputs.network);
  const base = networkOf(address, prefix);
  const network = `${formatIpv4(base)}/${prefix}`;
  const newPrefix = chooseNewPrefix(inputs, prefix, network);
  const { available, networks } = splitIpv4(base, prefix, newPrefix, LIST_LIMIT);
  const count = inputs.by === 'count' ? inputs.count : available;
  const unused = available - count;
  return {
    network,
    normalised: base !== address,
    newPrefix,
    count,
    unused,
    firstUnused: unused > 0 ? formatIpv4(base + count * blockSize(newPrefix)) : null,
    subnets: networks.slice(0, count).map((start) => {
      const block = ipv4Block(start, newPrefix);
      return {
        cidr: `${formatIpv4(start)}/${newPrefix}`,
        first: formatIpv4(block.firstHost),
        last: formatIpv4(block.lastHost),
        broadcast: newPrefix >= 31 ? '' : formatIpv4(block.broadcast),
        usable: block.usable,
      };
    }),
  };
}

export function calculate(inputs: Inputs): Readout {
  const split = splitNetwork(inputs);
  const { address } = parseIpv4Cidr(inputs.network);
  const sample = ipv4Block(0, split.newPrefix);
  const notes: ReadoutSection[] = [];
  if (split.normalised) {
    notes.push({
      kind: 'note',
      tone: 'info',
      text: s.hostBitsSet(formatIpv4(address), split.network),
    });
  }
  if (split.unused > 0 && split.firstUnused) {
    notes.push({
      kind: 'note',
      tone: 'info',
      text: s.unusedSpace(split.unused, split.firstUnused),
    });
  }
  if (split.subnets.length < split.count) {
    notes.push({
      kind: 'note',
      tone: 'warn',
      text: s.truncated(formatNumber(split.subnets.length, 0), formatNumber(split.count, 0)),
    });
  }

  return {
    summary: { tone: 'ok', text: s.summary(split.count, split.network, split.newPrefix) },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.subnets, value: formatNumber(split.count, 0) },
          { label: s.eachPrefix, value: `/${split.newPrefix}` },
          { label: s.addressesEach, value: formatNumber(sample.size, 0) },
          { label: s.hostsEach, value: formatNumber(sample.usable, 0) },
        ],
      },
      ...notes,
      {
        kind: 'table',
        title: s.tableTitle,
        columns: [s.number, s.subnet, s.hostRange, s.broadcast],
        rows: split.subnets.map((subnet, index) => [
          String(index + 1),
          subnet.cidr,
          s.range(subnet.first, subnet.last),
          subnet.broadcast || s.none,
        ]),
        numeric: [0],
      },
      {
        kind: 'code',
        title: s.listTitle,
        text: split.subnets.map((subnet) => subnet.cidr).join('\n'),
      },
    ],
  };
}
