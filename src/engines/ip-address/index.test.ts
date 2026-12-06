import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  classifyIpv4,
  formatIpv4,
  formatIpv4Binary,
  formatIpv4Hex,
  formatIpv6,
  formatIpv6Expanded,
  ipv4Block,
  ipv4ReverseName,
  ipv4ToMapped,
  ipv6ReverseName,
  isIpv4Mapped,
  parseIpv4,
  parseIpv4Cidr,
  parseIpv6,
  prefixFromMask,
  prefixMask,
  rangeToCidrs,
  splitIpv4,
} from '.';

const show = (blocks: { address: number; prefix: number }[]) =>
  blocks.map((block) => `${formatIpv4(block.address)}/${block.prefix}`);

describe('IPv4 parsing and printing', () => {
  it('reads dotted decimal into the 32-bit value', () => {
    expect(parseIpv4('192.168.0.1')).toBe(3232235521);
    expect(parseIpv4('0.0.0.0')).toBe(0);
    expect(parseIpv4(' 255.255.255.255 ')).toBe(4294967295);
    expect(parseIpv4('8.8.8.8')).toBe(134744072);
  });

  it('prints every form', () => {
    expect(formatIpv4(3232235521)).toBe('192.168.0.1');
    expect(formatIpv4Hex(3232235521)).toBe('0xC0A80001');
    expect(formatIpv4Hex(0)).toBe('0x00000000');
    expect(formatIpv4Binary(3232235521)).toBe('11000000.10101000.00000000.00000001');
    expect(ipv4ReverseName(3232235521)).toBe('1.0.168.192.in-addr.arpa');
  });

  it('round-trips at the edges', () => {
    for (const value of [0, 1, 255, 256, 2 ** 31 - 1, 2 ** 31, 2 ** 32 - 1]) {
      expect(parseIpv4(formatIpv4(value))).toBe(value);
    }
  });

  it('explains what is wrong', () => {
    expect(() => parseIpv4('')).toThrow('Enter an IPv4 address, such as 192.168.1.10.');
    expect(() => parseIpv4('1.2.3')).toThrow('“1.2.3” is not an IPv4 address.');
    expect(() => parseIpv4('1.2.3.256')).toThrow('256 is larger than 255');
    expect(() => parseIpv4('1.2.3.1000')).toThrow('1000 is larger than 255');
    expect(() => parseIpv4('010.0.0.1')).toThrow('“010” has a leading zero.');
    expect(() => parseIpv4('١.٢.٣.٤')).toThrow(ToolError);
    expect(() => parseIpv4('1.2.3.4\n')).not.toThrow();
    expect(() => parseIpv4('-1.2.3.4')).toThrow(ToolError);
  });
});

describe('prefixes and masks', () => {
  it('converts both ways', () => {
    expect(formatIpv4(prefixMask(24))).toBe('255.255.255.0');
    expect(formatIpv4(prefixMask(0))).toBe('0.0.0.0');
    expect(formatIpv4(prefixMask(32))).toBe('255.255.255.255');
    expect(formatIpv4(prefixMask(19))).toBe('255.255.224.0');
    for (let prefix = 0; prefix <= 32; prefix += 1) {
      expect(prefixFromMask(prefixMask(prefix))).toBe(prefix);
    }
    expect(prefixFromMask(parseIpv4('255.0.255.0'))).toBeNull();
    expect(prefixFromMask(parseIpv4('0.255.255.255'))).toBeNull();
  });

  it('reads a CIDR in its three spellings', () => {
    expect(parseIpv4Cidr('10.1.2.3/8')).toEqual({ address: parseIpv4('10.1.2.3'), prefix: 8 });
    expect(parseIpv4Cidr('10.1.2.3/255.255.0.0').prefix).toBe(16);
    expect(parseIpv4Cidr('10.1.2.3 255.255.255.252').prefix).toBe(30);
    expect(parseIpv4Cidr('10.1.2.3 / 0').prefix).toBe(0);
    expect(parseIpv4Cidr('10.1.2.3', 32).prefix).toBe(32);
  });

  it('refuses bad prefixes and masks', () => {
    expect(() => parseIpv4Cidr('')).toThrow('Enter an address with a prefix length');
    expect(() => parseIpv4Cidr('10.0.0.1')).toThrow('Add a prefix length such as /24');
    expect(() => parseIpv4Cidr('10.0.0.1/33')).toThrow('“33” is not a prefix length.');
    expect(() => parseIpv4Cidr('10.0.0.1/-1')).toThrow('“-1” is not a prefix length.');
    expect(() => parseIpv4Cidr('10.0.0.1/255.0.255.0')).toThrow(
      '255.0.255.0 is not a valid netmask',
    );
    expect(() => parseIpv4Cidr('10.0.0.1/24/2')).toThrow(ToolError);
  });
});

describe('ipv4Block', () => {
  it('matches a hand-worked /24', () => {
    const block = ipv4Block(parseIpv4('192.168.10.37'), 24);
    expect(formatIpv4(block.network)).toBe('192.168.10.0');
    expect(formatIpv4(block.broadcast)).toBe('192.168.10.255');
    expect(formatIpv4(block.mask)).toBe('255.255.255.0');
    expect(formatIpv4(block.wildcard)).toBe('0.0.0.255');
    expect(formatIpv4(block.firstHost)).toBe('192.168.10.1');
    expect(formatIpv4(block.lastHost)).toBe('192.168.10.254');
    expect(block.size).toBe(256);
    expect(block.usable).toBe(254);
  });

  it('handles an unaligned /19', () => {
    const block = ipv4Block(parseIpv4('172.16.77.200'), 19);
    expect(formatIpv4(block.network)).toBe('172.16.64.0');
    expect(formatIpv4(block.broadcast)).toBe('172.16.95.255');
    expect(block.usable).toBe(8190);
  });

  it('treats /31, /32 and /0 correctly', () => {
    const p2p = ipv4Block(parseIpv4('10.0.0.1'), 31);
    expect([formatIpv4(p2p.firstHost), formatIpv4(p2p.lastHost), p2p.usable]).toEqual([
      '10.0.0.0',
      '10.0.0.1',
      2,
    ]);
    const host = ipv4Block(parseIpv4('10.0.0.1'), 32);
    expect([formatIpv4(host.firstHost), formatIpv4(host.lastHost), host.usable]).toEqual([
      '10.0.0.1',
      '10.0.0.1',
      1,
    ]);
    const all = ipv4Block(parseIpv4('203.0.113.9'), 0);
    expect(formatIpv4(all.network)).toBe('0.0.0.0');
    expect(formatIpv4(all.broadcast)).toBe('255.255.255.255');
    expect(all.size).toBe(4294967296);
    expect(all.usable).toBe(4294967294);
  });
});

describe('rangeToCidrs', () => {
  it('matches a hand-worked range', () => {
    expect(show(rangeToCidrs(parseIpv4('192.168.1.10'), parseIpv4('192.168.1.99')))).toEqual([
      '192.168.1.10/31',
      '192.168.1.12/30',
      '192.168.1.16/28',
      '192.168.1.32/27',
      '192.168.1.64/27',
      '192.168.1.96/30',
    ]);
  });

  it('covers single addresses, aligned blocks and the whole space', () => {
    expect(show(rangeToCidrs(parseIpv4('1.2.3.4'), parseIpv4('1.2.3.4')))).toEqual(['1.2.3.4/32']);
    expect(show(rangeToCidrs(parseIpv4('10.0.0.0'), parseIpv4('10.255.255.255')))).toEqual([
      '10.0.0.0/8',
    ]);
    expect(show(rangeToCidrs(0, 2 ** 32 - 1))).toEqual(['0.0.0.0/0']);
    expect(show(rangeToCidrs(parseIpv4('128.0.0.0'), 2 ** 32 - 1))).toEqual(['128.0.0.0/1']);
  });

  it('needs 62 blocks for the worst case, and always covers exactly', () => {
    const blocks = rangeToCidrs(1, 2 ** 32 - 2);
    expect(blocks).toHaveLength(62);
    const total = blocks.reduce((sum, block) => sum + 2 ** (32 - block.prefix), 0);
    expect(total).toBe(2 ** 32 - 2);
    let next = 1;
    for (const block of blocks) {
      expect(block.address).toBe(next);
      expect(block.address % 2 ** (32 - block.prefix)).toBe(0);
      next += 2 ** (32 - block.prefix);
    }
  });
});

describe('splitIpv4', () => {
  it('lists the subnets in order and counts all of them', () => {
    const split = splitIpv4(parseIpv4('10.20.0.0'), 16, 18, 10);
    expect(split.available).toBe(4);
    expect(split.networks.map(formatIpv4)).toEqual([
      '10.20.0.0',
      '10.20.64.0',
      '10.20.128.0',
      '10.20.192.0',
    ]);
    const capped = splitIpv4(parseIpv4('10.0.0.0'), 8, 30, 3);
    expect(capped.available).toBe(4194304);
    expect(capped.networks.map(formatIpv4)).toEqual(['10.0.0.0', '10.0.0.4', '10.0.0.8']);
    expect(splitIpv4(parseIpv4('10.0.0.9'), 24, 24, 5).networks.map(formatIpv4)).toEqual([
      '10.0.0.0',
    ]);
  });
});

describe('classifyIpv4', () => {
  it.each([
    ['10.9.8.7', 'private'],
    ['172.31.255.255', 'private'],
    ['172.32.0.0', 'public'],
    ['192.168.0.1', 'private'],
    ['127.0.0.1', 'loopback'],
    ['169.254.1.1', 'linkLocal'],
    ['100.64.0.1', 'shared'],
    ['100.128.0.1', 'public'],
    ['192.0.2.55', 'documentation'],
    ['198.51.100.1', 'documentation'],
    ['203.0.113.200', 'documentation'],
    ['198.19.255.255', 'benchmarking'],
    ['224.0.0.251', 'multicast'],
    ['239.255.255.250', 'multicast'],
    ['240.0.0.1', 'reserved'],
    ['255.255.255.255', 'broadcast'],
    ['0.1.2.3', 'thisNetwork'],
    ['192.0.0.9', 'protocol'],
    ['8.8.8.8', 'public'],
  ])('%s is %s', (address, kind) => {
    expect(classifyIpv4(parseIpv4(address)).kind).toBe(kind);
  });
});

describe('IPv6 parsing', () => {
  it('reads every textual form to the same value', () => {
    const full = parseIpv6('2001:0db8:0000:0000:0000:ff00:0042:8329').value;
    expect(parseIpv6('2001:db8::ff00:42:8329').value).toBe(full);
    expect(parseIpv6('2001:DB8:0:0:0:FF00:42:8329').value).toBe(full);
    expect(parseIpv6('[2001:db8::ff00:42:8329]').value).toBe(full);
    expect(full).toBe(0x20010db8000000000000ff0000428329n);
  });

  it('handles the short forms and the edges', () => {
    expect(parseIpv6('::').value).toBe(0n);
    expect(parseIpv6('::1').value).toBe(1n);
    expect(parseIpv6('1::').value).toBe(1n << 112n);
    expect(parseIpv6('ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff').value).toBe((1n << 128n) - 1n);
    expect(parseIpv6('1:2:3:4:5:6:7::').value).toBe(0x00010002000300040005000600070000n);
    expect(parseIpv6('::ffff:192.0.2.128').value).toBe(0xffffc0000280n);
    expect(parseIpv6('64:ff9b::198.51.100.7').value).toBe(0x0064ff9b0000000000000000c6336407n);
    expect(parseIpv6('fe80::1%eth0')).toEqual({
      value: 0xfe800000000000000000000000000001n,
      zone: 'eth0',
    });
  });

  it('explains what is wrong', () => {
    expect(() => parseIpv6('')).toThrow('Enter an IPv6 address');
    expect(() => parseIpv6('1.2.3.4')).toThrow('“1.2.3.4” is not an IPv6 address.');
    expect(() => parseIpv6('1::2::3')).toThrow('Only one :: may appear');
    expect(() => parseIpv6('1:2:3:4:5:6:7:8:9')).toThrow('has eight groups; this one has more');
    expect(() => parseIpv6('1:2:3:4:5:6:7::8')).toThrow('this one has more');
    expect(() => parseIpv6('1:2:3:4')).toThrow('Write them all, or use ::');
    expect(() => parseIpv6('12345::')).toThrow('“12345” is not a valid group.');
    expect(() => parseIpv6('g::1')).toThrow('“g” is not a valid group.');
    expect(() => parseIpv6(':1:2:3:4:5:6:7')).toThrow('cannot start or end with a single colon');
    expect(() => parseIpv6(':1::')).toThrow('cannot start or end with a single colon');
    expect(() => parseIpv6('1:::2')).toThrow('is not an IPv6 address');
    expect(() => parseIpv6('1.2.3.4::')).toThrow('is not an IPv6 address');
    expect(() => parseIpv6('::1.2.3.4:5')).toThrow(ToolError);
    expect(() => parseIpv6('::1.2.3.400')).toThrow('400 is larger than 255');
    expect(() => parseIpv6('fe80::1%')).toThrow('is not a usable zone index');
    expect(() => parseIpv6('fe80::1%e th0')).toThrow('is not a usable zone index');
    expect(() => parseIpv6('fe80::😀')).toThrow('is not a valid group');
  });
});

describe('IPv6 printing', () => {
  it('compresses as RFC 5952 says', () => {
    const fmt = (text: string) => formatIpv6(parseIpv6(text).value);
    expect(fmt('2001:0db8:0000:0000:0000:ff00:0042:8329')).toBe('2001:db8::ff00:42:8329');
    expect(fmt('2001:db8:0:0:1:0:0:1')).toBe('2001:db8::1:0:0:1');
    expect(fmt('2001:0:0:1:0:0:0:1')).toBe('2001:0:0:1::1');
    expect(fmt('2001:db8:0:1:1:1:1:1')).toBe('2001:db8:0:1:1:1:1:1');
    expect(fmt('0:0:0:0:0:0:0:0')).toBe('::');
    expect(fmt('0:0:0:0:0:0:0:1')).toBe('::1');
    expect(fmt('1:0:0:0:0:0:0:0')).toBe('1::');
    expect(fmt('::ffff:c000:280')).toBe('::ffff:192.0.2.128');
    expect(formatIpv6(parseIpv6('::ffff:c000:280').value, { mixed: false })).toBe(
      '::ffff:c000:280',
    );
  });

  it('expands and reverses', () => {
    const value = parseIpv6('2001:db8::567:89ab').value;
    expect(formatIpv6Expanded(value)).toBe('2001:0db8:0000:0000:0000:0000:0567:89ab');
    expect(ipv6ReverseName(value)).toBe(
      'b.a.9.8.7.6.5.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.8.b.d.0.1.0.0.2.ip6.arpa',
    );
  });

  it('maps IPv4 addresses', () => {
    const mapped = ipv4ToMapped(parseIpv4('192.168.0.1'));
    expect(isIpv4Mapped(mapped)).toBe(true);
    expect(formatIpv6(mapped)).toBe('::ffff:192.168.0.1');
    expect(formatIpv6(mapped, { mixed: false })).toBe('::ffff:c0a8:1');
    expect(isIpv4Mapped(1n)).toBe(false);
  });
});

describe('boundaries', () => {
  it('covers ranges at the top of the address space', () => {
    expect(show(rangeToCidrs(parseIpv4('128.0.0.0'), parseIpv4('255.255.255.255')))).toEqual([
      '128.0.0.0/1',
    ]);
    expect(show(rangeToCidrs(parseIpv4('255.255.255.254'), parseIpv4('255.255.255.255')))).toEqual([
      '255.255.255.254/31',
    ]);
    const start = parseIpv4('192.0.0.1');
    const end = parseIpv4('255.255.255.254');
    const blocks = rangeToCidrs(start, end);
    expect(blocks.reduce((sum, block) => sum + 2 ** (32 - block.prefix), 0)).toBe(end - start + 1);
    expect(blocks.length).toBeLessThanOrEqual(62);
    expect(show(rangeToCidrs(0, 2 ** 32 - 1))).toEqual(['0.0.0.0/0']);
  });

  it('refuses non-ASCII digits, odd separators and broken masks', () => {
    expect(() => parseIpv4('١.2.3.4')).toThrow(ToolError);
    expect(() => parseIpv4('1.2.3.4.5')).toThrow(ToolError);
    expect(() => parseIpv4('1..3.4')).toThrow(ToolError);
    expect(() => parseIpv4Cidr('10.0.0.0/33')).toThrow(ToolError);
    expect(() => parseIpv4Cidr('10.0.0.0/255.0.255.0')).toThrow(ToolError);
    expect(parseIpv4Cidr('10.0.0.0/0.0.0.0')).toEqual({ address: 167772160, prefix: 0 });
  });

  it('reads and prints IPv6 boundary forms', () => {
    expect(formatIpv6(parseIpv6('1:2:3:4:5:6:7::').value)).toBe('1:2:3:4:5:6:7:0');
    expect(formatIpv6(parseIpv6('::2:3:4:5:6:7:8').value)).toBe('0:2:3:4:5:6:7:8');
    expect(formatIpv6(parseIpv6('1:0:0:2:0:0:0:3').value)).toBe('1:0:0:2::3');
    expect(formatIpv6(parseIpv6('1:0:0:2:0:0:3:4').value)).toBe('1::2:0:0:3:4');
    expect(formatIpv6(parseIpv6('FFFF:FFFF:FFFF:FFFF:FFFF:FFFF:FFFF:FFFF').value)).toBe(
      'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff',
    );
    expect(() => parseIpv6(':::')).toThrow(ToolError);
    expect(() => parseIpv6('1::2::3')).toThrow(ToolError);
    expect(() => parseIpv6('1:2:3:4:5:6::1.2.3.4')).toThrow(ToolError);
    expect(() => parseIpv6('1.2.3.4::')).toThrow(ToolError);
    expect(() => parseIpv6('::1.2.3.4:1')).toThrow(ToolError);
    expect(() => parseIpv6('fe80::1%')).toThrow(ToolError);
    expect(() => parseIpv6('12345::')).toThrow(ToolError);
    expect(() => parseIpv6('::'.repeat(5000))).toThrow(ToolError);
  });
});
