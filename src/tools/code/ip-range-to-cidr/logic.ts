import { blockSize, formatIpv4, parseIpv4, rangeToCidrs } from '@/engines/ip-address';
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import type { Readout } from '@/lib/readout';
import type { Inputs } from './options';
import { s } from './strings';

export type CidrRow = { cidr: string; first: string; last: string; size: number };

export function coverRange(startText: string, endText: string): CidrRow[] {
  const start = parseIpv4(startText);
  const end = parseIpv4(endText);
  if (end < start) throw new ToolError(s.reversed);
  return rangeToCidrs(start, end).map(({ address, prefix }) => {
    const size = blockSize(prefix);
    return {
      cidr: `${formatIpv4(address)}/${prefix}`,
      first: formatIpv4(address),
      last: formatIpv4(address + size - 1),
      size,
    };
  });
}

export function calculate(inputs: Inputs): Readout {
  const blocks = coverRange(inputs.start, inputs.end);
  const total = blocks.reduce((sum, block) => sum + block.size, 0);
  const [only] = blocks;
  return {
    summary: {
      tone: 'ok',
      text: blocks.length === 1 && only ? s.summaryOne(only.cidr) : s.summary(blocks.length, total),
    },
    sections: [
      {
        kind: 'stats',
        stats: [
          { label: s.blocks, value: formatNumber(blocks.length, 0) },
          { label: s.addresses, value: formatNumber(total, 0) },
        ],
      },
      { kind: 'code', title: s.list, text: blocks.map((block) => block.cidr).join('\n') },
      {
        kind: 'table',
        title: s.blocksTitle,
        columns: [s.cidr, s.first, s.last, s.addresses],
        rows: blocks.map((block) => [
          block.cidr,
          block.first,
          block.last,
          formatNumber(block.size, 0),
        ]),
        numeric: [3],
      },
    ],
  };
}
