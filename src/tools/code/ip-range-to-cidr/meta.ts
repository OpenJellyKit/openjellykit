import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'ip-range-to-cidr',
  category: 'code',
  title: 'IP Range to CIDR Converter',
  description:
    'Turn a start-to-end IPv4 range into the shortest list of CIDR blocks that covers exactly those addresses.',
  intro:
    'Firewalls, cloud security groups and allow-lists usually want CIDR blocks, but address ranges are often handed over as a first and last address. Enter both ends and this tool lists the fewest CIDR blocks that together cover every address in the range and nothing outside it.\n\nEach block is shown with its first and last address and its size, and the whole list can be copied one block per line. Both ends are included, so a range of a single address gives one /32.',
  keywords: [
    'range to cidr',
    'cidr list',
    'ip range',
    'address range',
    'allow list',
    'firewall rules',
    'aggregate',
    'ipv4',
    'netblock',
  ],
  related: [
    'code/subnet-calculator',
    'code/subnet-splitter',
    'code/ip-address-converter',
    'code/ipv6-calculator',
  ],
  howItWorks: [
    'Starting at the first address, it takes the largest block that both begins at that address on a proper boundary and does not run past the last address.',
    'It moves to the address after that block and repeats until the whole range is covered.',
    'This greedy method always gives the minimal list; the worst case for IPv4 is 62 blocks.',
  ],
  faq: [
    {
      q: 'Why is my range not a single block?',
      a: 'A CIDR block must hold a power-of-two number of addresses and start on a multiple of its size. A range that does not meet both rules needs several blocks.',
    },
    {
      q: 'Are the first and last addresses included?',
      a: 'Yes. The blocks cover both ends and every address between them, with nothing extra.',
    },
    {
      q: 'Can it convert IPv6 ranges?',
      a: 'Not yet. This tool covers IPv4 ranges only.',
    },
  ],
});
