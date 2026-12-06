import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'subnet-splitter',
  category: 'code',
  title: 'Subnet Splitter',
  description:
    'Divide an IPv4 network into a number of equal subnets, or into subnets of a chosen prefix length, and list them.',
  intro:
    'Planning a VPC, a VLAN layout or an office network usually starts with one block that has to be carved up. Enter the network, such as 10.20.0.0/16, then either say how many subnets you need or which prefix length each should have. The splitter lists every subnet in order with its usable host range and broadcast address, ready to copy one per line.\n\nEqual subnets always come in powers of two, so asking for five gives five subnets of the size that fits eight, and the space left over is pointed out. Very large splits are counted in full and the first 1,024 are listed.',
  keywords: [
    'split subnet',
    'divide network',
    'subnetting',
    'cidr split',
    'vlsm',
    'vpc subnets',
    'network planning',
    'ipv4',
    'carve',
  ],
  related: [
    'code/subnet-calculator',
    'code/ip-range-to-cidr',
    'code/ip-address-converter',
    'code/ipv6-calculator',
  ],
  howItWorks: [
    'Splitting into N subnets borrows enough host bits to make at least N equal blocks: the new prefix is the old one plus that many bits.',
    'Splitting by prefix lists every block of that length that fits inside the network.',
    'If the address you typed has host bits set, the split starts from the network that contains it.',
    'Each subnet shows its usable range and broadcast address; /31 and /32 subnets have no broadcast address.',
  ],
  faq: [
    {
      q: 'Why did asking for 5 subnets make them smaller than I expected?',
      a: 'Equal CIDR subnets come in powers of two, so five subnets need the size that fits eight. The three unused blocks are left free and the tool tells you where they start.',
    },
    {
      q: 'Can it make subnets of different sizes?',
      a: 'No. It splits into equal subnets. For a mixed layout, split once, then split one of the resulting subnets again.',
    },
    {
      q: 'Why are only 1,024 subnets listed?',
      a: 'A /8 split into /30s is over four million subnets, too many to show usefully. The total is always counted; the list stops at the first 1,024, and the rest follow in the same steps.',
    },
  ],
});
