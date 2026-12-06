import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/ip-address', {
  emptyIpv4: 'Enter an IPv4 address, such as 192.168.1.10.',
  notIpv4: (text: string) =>
    `“${text}” is not an IPv4 address. Write it as four numbers from 0 to 255 separated by dots.`,
  octetTooLarge: (octet: string) => `${octet} is larger than 255, the most one part can hold.`,
  leadingZero: (octet: string) =>
    `“${octet}” has a leading zero. Some systems read that as octal, so write it without the zero.`,
  emptyCidr: 'Enter an address with a prefix length, such as 192.168.1.10/24.',
  missingPrefix: 'Add a prefix length such as /24, or a netmask such as 255.255.255.0.',
  badPrefix: (text: string) => `“${text}” is not a prefix length. Use a whole number from 0 to 32.`,
  badMask: (text: string) =>
    `${text} is not a valid netmask: its ones must all come before its zeros, as in 255.255.255.0.`,
  emptyIpv6: 'Enter an IPv6 address, such as 2001:db8::1.',
  notIpv6: (text: string) => `“${text}” is not an IPv6 address.`,
  badGroup: (group: string) =>
    `“${group}” is not a valid group. Each group is one to four hexadecimal digits.`,
  tooManyGroups: 'An IPv6 address has eight groups; this one has more.',
  tooFewGroups: 'An IPv6 address has eight groups. Write them all, or use :: for a run of zeros.',
  doubleColonTwice: 'Only one :: may appear in an address, or it would be ambiguous.',
  strayColon: 'An address cannot start or end with a single colon.',
  badZone: (zone: string) => `“${zone}” is not a usable zone index.`,
  typePublic: 'Public',
  typePrivate: 'Private (RFC 1918)',
  typeLoopback: 'Loopback',
  typeLinkLocal: 'Link-local',
  typeShared: 'Shared address space (carrier-grade NAT)',
  typeDocumentation: 'Documentation (not routed)',
  typeBenchmarking: 'Benchmark testing',
  typeMulticast: 'Multicast',
  typeBroadcast: 'Limited broadcast',
  typeReserved: 'Reserved for future use',
  typeThisNetwork: '“This network” (not a usable destination)',
  typeProtocol: 'IETF protocol assignments',
});
