import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. */
export const s = defineStrings('code/subnet-calculator', {
  address: 'IP address and prefix',
  addressHelp: 'Write it as 192.168.1.10/24, or follow the address with a netmask.',
  addressPlaceholder: '192.168.1.10/24',
  network: 'Network',
  subnet: 'Subnet',
  usableHosts: 'Usable hosts',
  totalAddresses: 'Total addresses',
  prefixLength: 'Prefix length',
  details: 'Details',
  binary: 'In binary',
  addressRow: 'Address',
  networkAddress: 'Network address',
  broadcastAddress: 'Broadcast address',
  netmask: 'Netmask',
  wildcard: 'Wildcard mask',
  firstHost: 'First usable host',
  lastHost: 'Last usable host',
  addressType: 'Address type',
  previousNetwork: 'Previous network',
  nextNetwork: 'Next network',
  none: 'None',
  summary: (cidr: string, hosts: string) => `${cidr}: ${hosts}`,
  hosts: (count: number) => pluralize(count, 'usable host'),
  singleHost: 'A /32 is a single address, used for one host or a route to it.',
  pointToPoint:
    'A /31 has no network or broadcast address: both addresses are usable on a point-to-point link (RFC 3021).',
  isNetwork: 'The address you entered is the network address of this subnet, not a host in it.',
  isBroadcast: 'The address you entered is the broadcast address of this subnet, not a host in it.',
  specialBlock: (type: string, block: string) => `${type}: part of ${block}.`,
});
