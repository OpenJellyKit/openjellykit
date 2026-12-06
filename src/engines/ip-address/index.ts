/**
 * IP address arithmetic shared by the networking tools: parsing and printing
 * IPv4 and IPv6 addresses, CIDR blocks, splitting and range covering.
 * IPv4 addresses are plain numbers (0 to 2^32 - 1); IPv6 addresses are bigints.
 */
export {
  IPV4_SPACE,
  blockSize,
  classifyIpv4,
  formatIpv4,
  formatIpv4Binary,
  formatIpv4Hex,
  ipv4Block,
  ipv4KindLabel,
  ipv4ReverseName,
  networkOf,
  octets,
  parseIpv4,
  parseIpv4Cidr,
  prefixFromMask,
  prefixMask,
  rangeToCidrs,
  splitIpv4,
} from './ipv4';
export type { Ipv4Block, Ipv4Cidr, Ipv4Classification, Ipv4Kind, Ipv4Split } from './ipv4';
export {
  IPV6_BITS,
  IPV6_MAX,
  formatIpv6,
  formatIpv6Expanded,
  ipv4ToMapped,
  ipv6Groups,
  ipv6ReverseName,
  isIpv4Mapped,
  parseIpv6,
} from './ipv6';
export type { ParsedIpv6 } from './ipv6';
