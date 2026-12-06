import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'ipv6-calculator',
  category: 'code',
  title: 'IPv6 Calculator',
  description:
    'Expand and compress IPv6 addresses, see the network and range of a prefix, the address type and its ip6.arpa name.',
  intro:
    'Paste an IPv6 address in any form, with or without a prefix length. The calculator writes it out in full and in the canonical compressed form of RFC 5952, names its type (global, unique local, link-local, multicast, documentation, IPv4-mapped and more), and gives the ip6.arpa name used for reverse DNS.\n\nAdd a prefix such as /48 or /64 to see the network it belongs to, its first and last address, how many addresses it holds and how many /64 subnets fit inside. Every figure is computed exactly, without rounding, even for a /0.',
  keywords: [
    'ipv6 subnet',
    'ipv6 prefix',
    'expand ipv6',
    'compress ipv6',
    'shorten ipv6',
    'ip6.arpa',
    'reverse dns',
    'rfc 5952',
    'link-local',
    'unique local',
    'cidr',
  ],
  related: [
    'code/subnet-calculator',
    'code/ip-address-converter',
    'code/subnet-splitter',
    'code/ip-range-to-cidr',
  ],
  howItWorks: [
    'The address is read as one 128-bit number, accepting :: shorthand, a trailing dotted IPv4 part, brackets and a %zone.',
    'Compression follows RFC 5952: lower case, no leading zeros, and the longest run of two or more zero groups replaced by ::.',
    'The prefix keeps the leading bits and clears the rest to give the network; setting the rest gives the last address.',
    'Address types come from the IANA IPv6 special-purpose and address-space registries.',
  ],
  faq: [
    {
      q: 'Why does my compressed address look different from how I wrote it?',
      a: 'IPv6 allows several spellings of one address. RFC 5952 picks one: lower case, the longest run of zeros shortened (the first one if two runs tie), and a single zero group left as 0.',
    },
    {
      q: 'What is the zone index after the % sign?',
      a: 'It names the network interface a link-local address belongs to, such as eth0. It is kept and shown, but it is not part of the address itself.',
    },
    {
      q: 'Are the counts rounded?',
      a: 'No. The arithmetic uses whole 128-bit numbers, so even 2^128 is shown exactly.',
    },
  ],
});
