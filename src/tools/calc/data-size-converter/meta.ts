import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'data-size-converter',
  category: 'calc',
  title: 'Data Size Converter',
  description:
    'Convert bits and bytes to decimal kB, MB, GB and TB and to binary KiB, MiB, GiB and TiB in one view.',
  intro:
    'Type a size and choose its unit to see it in bits, bytes, the decimal (SI) multiples kB, MB, GB and TB, and the binary (IEC) multiples KiB, MiB, GiB and TiB.\n\nThe two families explain why a drive sold as 1 TB shows up as about 931 GiB: the maker counts in powers of 1,000, while many operating systems count in powers of 1,024 and still write "GB". Seeing both side by side makes the gap obvious.',
  keywords: [
    'bytes',
    'bits',
    'megabytes',
    'gigabytes',
    'mebibytes',
    'gibibytes',
    'kib',
    'mib',
    'gib',
    'si prefixes',
    'iec prefixes',
    'storage',
    'file size',
  ],
  related: ['calc/unit-converter', 'calc/number-base-converter', 'calc/percentage-calculator'],
  faq: [
    {
      q: 'What is the difference between MB and MiB?',
      a: 'A megabyte (MB) is 1,000,000 bytes, a decimal SI multiple. A mebibyte (MiB) is 1,048,576 bytes, 1,024 × 1,024, from the IEC binary prefixes. The gap grows with each step: a GiB is about 7.4% bigger than a GB.',
    },
    {
      q: 'Why does my new drive look smaller than advertised?',
      a: 'Drives are sold in decimal units, while many systems report binary ones under decimal names. A 1 TB drive holds 10¹² bytes, which is about 931 GiB.',
    },
    {
      q: 'How do bits relate to bytes?',
      a: 'A byte is 8 bits. Network speeds are usually given in bits per second, so a 100 Mbit/s line moves at most 12.5 MB per second.',
    },
  ],
  preset: { of: 'calc/unit-converter', values: { kind: 'data', data: 'mb' } },
});
