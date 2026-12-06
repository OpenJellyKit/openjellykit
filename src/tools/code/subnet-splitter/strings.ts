import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. */
export const s = defineStrings('code/subnet-splitter', {
  network: 'Network to split',
  networkPlaceholder: '10.20.0.0/16',
  networkHelp: 'An address with a prefix length, or followed by a netmask.',
  splitBy: 'Split into',
  byCount: 'A number of subnets',
  byPrefix: 'Subnets of a prefix',
  count: 'How many subnets',
  countHelp:
    'Equal subnets come in powers of two, so the size is chosen to fit at least this many.',
  newPrefix: 'New prefix length',
  newPrefixHelp: 'Longer than the network’s own prefix: /24 inside a /16 makes 256 subnets.',
  formTitle: 'Network',
  resultTitle: 'Subnets',
  subnets: 'Subnets',
  eachPrefix: 'Each subnet',
  addressesEach: 'Addresses each',
  hostsEach: 'Usable hosts each',
  listTitle: 'One per line',
  tableTitle: 'Subnets in order',
  number: '#',
  subnet: 'Subnet',
  hostRange: 'Usable hosts',
  broadcast: 'Broadcast',
  range: (first: string, last: string) => `${first} – ${last}`,
  none: 'None',
  summary: (count: number, network: string, prefix: number) =>
    `${pluralize(count, 'subnet')} of /${prefix} in ${network}`,
  countTooSmall: 'Ask for at least one subnet.',
  countNotWhole: 'The number of subnets must be a whole number.',
  countTooLarge: (count: string, network: string, most: string) =>
    `${network} cannot hold ${count} subnets: it has room for at most ${most}, one per address.`,
  prefixNotWhole: 'The new prefix length must be a whole number from 0 to 32.',
  prefixTooShort: (prefix: number, network: string) =>
    `A /${prefix} is larger than ${network}. Choose a longer prefix to split it.`,
  hostBitsSet: (typed: string, network: string) =>
    `${typed} has host bits set, so the split starts from its network, ${network}.`,
  unusedSpace: (count: number, first: string) =>
    count === 1
      ? `Equal subnets come in powers of two. One more of the same size is left unallocated, at ${first}.`
      : `Equal subnets come in powers of two. ${pluralize(count, 'more subnet')} of the same size are left unallocated, starting at ${first}.`,
  truncated: (shown: string, total: string) =>
    `Showing the first ${shown} of ${total} subnets. The rest continue in the same steps.`,
});
