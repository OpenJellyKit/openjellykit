import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. */
export const s = defineStrings('code/ip-range-to-cidr', {
  start: 'First address',
  end: 'Last address',
  startPlaceholder: '192.168.1.10',
  endPlaceholder: '192.168.1.99',
  endHelp: 'Both ends are included in the range.',
  range: 'Range',
  blocksTitle: 'CIDR blocks',
  blocks: 'Blocks',
  addresses: 'Addresses',
  cidr: 'CIDR',
  first: 'First',
  last: 'Last',
  list: 'One per line',
  reversed: 'The last address comes before the first. Swap them round.',
  summary: (blocks: number, addresses: number) =>
    `${pluralize(blocks, 'block')} cover ${pluralize(addresses, 'address', 'addresses')} exactly`,
  summaryOne: (block: string) => `The range is exactly one block: ${block}`,
});
