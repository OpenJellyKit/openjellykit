import { describe, expect, it } from 'vitest';
import { classifyIpv4, parseIpv4, parseIpv6 } from '@/engines/ip-address';
import { defaultValues } from '@/lib/fields';
import {
  formatMac,
  generateAddress,
  parseIpv6Cidr,
  randomDocumentationIpv4,
  randomIpv4InBlock,
  randomIpv6InBlock,
  randomMacBytes,
  randomPrivateIpv4,
  randomPublicIpv4,
  type RandomSource,
} from './logic';
import { fields, type Options } from './options';
import { s } from './strings';

const defaults = defaultValues(fields) as Options;
const opts = (over: Partial<Options>): Options => ({ ...defaults, ...over });

/** A source whose integers come from a list (each taken modulo the bound) and whose bytes repeat one value. */
function fixed(ints: number[], byte = 0): RandomSource {
  let index = 0;
  return {
    int: (max) => {
      const value = ints[index % ints.length] ?? 0;
      index += 1;
      return value % max;
    },
    bytes: (count) => new Uint8Array(count).fill(byte),
  };
}

const lowest = fixed([0], 0x00);
const highest: RandomSource = {
  int: (max) => max - 1,
  bytes: (count) => new Uint8Array(count).fill(0xff),
};

describe('IPv4', () => {
  it('maps the private draw onto 10/8, then 172.16/12, then 192.168/16', () => {
    expect(randomPrivateIpv4(fixed([0]))).toBe(parseIpv4('10.0.0.0'));
    expect(randomPrivateIpv4(fixed([2 ** 24 - 1]))).toBe(parseIpv4('10.255.255.255'));
    expect(randomPrivateIpv4(fixed([2 ** 24]))).toBe(parseIpv4('172.16.0.0'));
    expect(randomPrivateIpv4(fixed([2 ** 24 + 2 ** 20 - 1]))).toBe(parseIpv4('172.31.255.255'));
    expect(randomPrivateIpv4(fixed([2 ** 24 + 2 ** 20]))).toBe(parseIpv4('192.168.0.0'));
    expect(randomPrivateIpv4(highest)).toBe(parseIpv4('192.168.255.255'));
  });

  it('covers all three documentation blocks', () => {
    expect(randomDocumentationIpv4(fixed([0]))).toBe(parseIpv4('192.0.2.0'));
    expect(randomDocumentationIpv4(fixed([255]))).toBe(parseIpv4('192.0.2.255'));
    expect(randomDocumentationIpv4(fixed([256]))).toBe(parseIpv4('198.51.100.0'));
    expect(randomDocumentationIpv4(fixed([767]))).toBe(parseIpv4('203.0.113.255'));
  });

  it('redraws until an address is public', () => {
    const draws = [parseIpv4('10.1.2.3'), parseIpv4('127.0.0.1'), parseIpv4('8.8.8.8')];
    expect(randomPublicIpv4(fixed(draws))).toBe(parseIpv4('8.8.8.8'));
  });

  it('gives up with an error if the source never yields a public address', () => {
    expect(() => randomPublicIpv4(fixed([parseIpv4('10.0.0.1')]))).toThrow();
  });

  it('keeps CIDR draws inside the block, skipping network and broadcast when asked', () => {
    const net = parseIpv4('10.20.0.0');
    expect(randomIpv4InBlock(net, 16, true, lowest)).toBe(parseIpv4('10.20.0.1'));
    expect(randomIpv4InBlock(net, 16, true, highest)).toBe(parseIpv4('10.20.255.254'));
    expect(randomIpv4InBlock(net, 16, false, lowest)).toBe(parseIpv4('10.20.0.0'));
    expect(randomIpv4InBlock(net, 16, false, highest)).toBe(parseIpv4('10.20.255.255'));
  });

  it('uses every address of /31 and /32 blocks, which have no broadcast', () => {
    const net = parseIpv4('192.0.2.6');
    expect(randomIpv4InBlock(net, 31, true, lowest)).toBe(parseIpv4('192.0.2.6'));
    expect(randomIpv4InBlock(net, 31, true, highest)).toBe(parseIpv4('192.0.2.7'));
    expect(randomIpv4InBlock(net, 32, true, highest)).toBe(net);
    expect(randomIpv4InBlock(net, 30, true, lowest)).toBe(parseIpv4('192.0.2.5'));
    expect(randomIpv4InBlock(net, 30, true, highest)).toBe(parseIpv4('192.0.2.6'));
  });

  it('handles the whole space as /0', () => {
    expect(randomIpv4InBlock(0, 0, false, highest)).toBe(2 ** 32 - 1);
    expect(randomIpv4InBlock(0, 0, true, highest)).toBe(2 ** 32 - 2);
  });

  it('formats through the tool options', () => {
    expect(generateAddress(opts({ ipv4Scope: 'any' }), highest)).toBe('255.255.255.255');
    expect(generateAddress(opts({ ipv4Scope: 'private' }), lowest)).toBe('10.0.0.0');
    expect(generateAddress(opts({ ipv4Scope: 'documentation' }), highest)).toBe('203.0.113.255');
    expect(generateAddress(opts({ ipv4Scope: 'cidr', ipv4Cidr: '10.20.30.40/16' }), lowest)).toBe(
      '10.20.0.1',
    );
    expect(
      generateAddress(
        opts({ ipv4Scope: 'cidr', ipv4Cidr: ' 172.16.5.0 255.255.255.0 ', appendPrefix: true }),
        highest,
      ),
    ).toBe('172.16.5.254/24');
  });

  it('produces only addresses of the chosen kind with the real generator', () => {
    for (let index = 0; index < 300; index += 1) {
      const pub = generateAddress(opts({ ipv4Scope: 'public' }));
      expect(classifyIpv4(parseIpv4(pub)).kind).toBe('public');
      const priv = generateAddress(opts({ ipv4Scope: 'private' }));
      expect(classifyIpv4(parseIpv4(priv)).kind).toBe('private');
      const doc = generateAddress(opts({ ipv4Scope: 'documentation' }));
      expect(classifyIpv4(parseIpv4(doc)).kind).toBe('documentation');
      const inBlock = parseIpv4(
        generateAddress(opts({ ipv4Scope: 'cidr', ipv4Cidr: '10.9.8.0/29' })),
      );
      expect(inBlock).toBeGreaterThan(parseIpv4('10.9.8.0'));
      expect(inBlock).toBeLessThan(parseIpv4('10.9.8.7'));
    }
  });

  it('explains a bad or empty block', () => {
    expect(() => generateAddress(opts({ ipv4Scope: 'cidr', ipv4Cidr: '  ' }))).toThrow(s.emptyCidr);
    expect(() => generateAddress(opts({ ipv4Scope: 'cidr', ipv4Cidr: '10.0.0.0' }))).toThrow(
      /prefix length/,
    );
    expect(() => generateAddress(opts({ ipv4Scope: 'cidr', ipv4Cidr: '10.0.0.0/33' }))).toThrow(
      /not a prefix length/,
    );
    expect(() => generateAddress(opts({ ipv4Scope: 'cidr', ipv4Cidr: '300.1.1.1/8' }))).toThrow(
      /larger than 255/,
    );
    expect(() => generateAddress(opts({ ipv4Scope: 'cidr', ipv4Cidr: '１０.0.0.0/8' }))).toThrow(
      /not an IPv4 address/,
    );
    expect(() => generateAddress(opts({ ipv4Scope: 'cidr', ipv4Cidr: '__proto__/8' }))).toThrow(
      /not an IPv4 address/,
    );
  });
});

describe('IPv6', () => {
  it('reads a CIDR block', () => {
    expect(parseIpv6Cidr(' 2001:db8::/32 ')).toEqual({
      address: parseIpv6('2001:db8::').value,
      prefix: 32,
    });
    expect(parseIpv6Cidr('::/0').prefix).toBe(0);
    expect(parseIpv6Cidr('[fe80::1]/128').prefix).toBe(128);
  });

  it('explains a bad block', () => {
    expect(() => parseIpv6Cidr('')).toThrow(s.emptyIpv6Cidr);
    expect(() => parseIpv6Cidr('2001:db8::')).toThrow(s.missingIpv6Prefix);
    expect(() => parseIpv6Cidr('2001:db8::/129')).toThrow(s.badIpv6Prefix('129'));
    expect(() => parseIpv6Cidr('2001:db8::/')).toThrow(s.badIpv6Prefix(''));
    expect(() => parseIpv6Cidr('2001:db8::/-1')).toThrow(s.badIpv6Prefix('-1'));
    expect(() => parseIpv6Cidr('2001:zz8::/32')).toThrow(/not a valid group/);
    expect(() => parseIpv6Cidr('hello/64')).toThrow(/not an IPv6 address/);
    expect(() => parseIpv6Cidr('🙂::/64')).toThrow();
  });

  it('keeps the prefix bits and randomises the rest', () => {
    const net = parseIpv6('2001:db8:1234::').value;
    expect(randomIpv6InBlock(net, 48, lowest)).toBe(net);
    expect(randomIpv6InBlock(net, 48, highest)).toBe(
      parseIpv6('2001:db8:1234:ffff:ffff:ffff:ffff:ffff').value,
    );
    expect(randomIpv6InBlock(parseIpv6('2001:db8:1234:5678::9').value, 48, lowest)).toBe(net);
    expect(randomIpv6InBlock(net, 128, highest)).toBe(net);
    expect(randomIpv6InBlock(net, 0, highest)).toBe((1n << 128n) - 1n);
  });

  it('handles prefixes that do not fall on a group boundary', () => {
    const net = parseIpv6('2000::').value;
    expect(randomIpv6InBlock(net, 3, highest)).toBe(
      parseIpv6('3fff:ffff:ffff:ffff:ffff:ffff:ffff:ffff').value,
    );
    expect(randomIpv6InBlock(net, 3, lowest)).toBe(net);
  });

  it('formats through the tool options', () => {
    const base = opts({ kind: 'ipv6' });
    expect(generateAddress({ ...base, ipv6Scope: 'documentation' }, lowest)).toBe('2001:db8::');
    expect(generateAddress({ ...base, ipv6Scope: 'uniqueLocal' }, lowest)).toBe('fd00::');
    expect(generateAddress({ ...base, ipv6Scope: 'global' }, highest)).toBe(
      '3fff:ffff:ffff:ffff:ffff:ffff:ffff:ffff',
    );
    expect(
      generateAddress({ ...base, ipv6Scope: 'documentation', ipv6Style: 'expanded' }, lowest),
    ).toBe('2001:0db8:0000:0000:0000:0000:0000:0000');
    expect(
      generateAddress({ ...base, ipv6Scope: 'uniqueLocal', uppercase: true }, fixed([0], 0xab)),
    ).toBe('FDAB:ABAB:ABAB:ABAB:ABAB:ABAB:ABAB:ABAB');
    expect(
      generateAddress(
        { ...base, ipv6Scope: 'cidr', ipv6Cidr: '2001:db8:1234::/48', appendPrefix: true },
        lowest,
      ),
    ).toBe('2001:db8:1234::/48');
  });

  it('never writes IPv4-mapped addresses in dotted form', () => {
    const base = opts({ kind: 'ipv6', ipv6Scope: 'cidr', ipv6Cidr: '::ffff:0:0/96' });
    expect(generateAddress(base, fixed([0], 0x01))).toBe('::ffff:101:101');
  });

  it('stays inside the block with the real generator', () => {
    const base = opts({ kind: 'ipv6' });
    for (let index = 0; index < 200; index += 1) {
      expect(generateAddress({ ...base, ipv6Scope: 'documentation' })).toMatch(/^2001:db8:/);
      expect(generateAddress({ ...base, ipv6Scope: 'uniqueLocal' })).toMatch(/^fd[0-9a-f]{2}:/);
      const global = parseIpv6(generateAddress({ ...base, ipv6Scope: 'global' })).value;
      expect(global >> 125n).toBe(1n);
    }
  });
});

describe('MAC', () => {
  it('sets the locally administered bit and clears the multicast bit', () => {
    expect(randomMacBytes('local', highest)[0]).toBe(0xfe);
    expect(randomMacBytes('local', lowest)[0]).toBe(0x02);
    expect(randomMacBytes('universal', highest)[0]).toBe(0xfe);
    expect(randomMacBytes('universal', lowest)[0]).toBe(0x00);
    expect(randomMacBytes('universal', fixed([0], 0x03))[0]).toBe(0x02);
  });

  it('writes every style', () => {
    const bytes = Uint8Array.from([0x02, 0x1a, 0x2b, 0x3c, 0x4d, 0x5e]);
    expect(formatMac(bytes, 'colon', false)).toBe('02:1a:2b:3c:4d:5e');
    expect(formatMac(bytes, 'hyphen', true)).toBe('02-1A-2B-3C-4D-5E');
    expect(formatMac(bytes, 'dot', false)).toBe('021a.2b3c.4d5e');
    expect(formatMac(bytes, 'bare', true)).toBe('021A2B3C4D5E');
  });

  it('formats through the tool options', () => {
    const base = opts({ kind: 'mac' });
    expect(generateAddress(base, highest)).toBe('fe:ff:ff:ff:ff:ff');
    expect(generateAddress({ ...base, macStyle: 'hyphen', uppercase: true }, lowest)).toBe(
      '02-00-00-00-00-00',
    );
  });

  it('always yields unicast, locally administered addresses by default', () => {
    for (let index = 0; index < 500; index += 1) {
      const mac = generateAddress(opts({ kind: 'mac' }));
      expect(mac).toMatch(/^[0-9a-f]{2}(:[0-9a-f]{2}){5}$/);
      const first = Number.parseInt(mac.slice(0, 2), 16);
      expect(first & 0x01).toBe(0);
      expect(first & 0x02).toBe(2);
    }
  });
});

describe('review probes', () => {
  it('accepts a dotted netmask and a space-separated mask', () => {
    for (const block of ['10.20.0.0/255.255.0.0', '10.20.0.0 255.255.0.0']) {
      const out = generateAddress(opts({ ipv4Scope: 'cidr', ipv4Cidr: block, appendPrefix: true }));
      expect(out).toMatch(/^10\.20\.\d+\.\d+\/16$/);
    }
    expect(() =>
      generateAddress(opts({ ipv4Scope: 'cidr', ipv4Cidr: '10.0.0.0/255.0.255.0' })),
    ).toThrow();
  });

  it('round-trips 500 compressed and full IPv6 addresses through the parser', () => {
    for (const style of ['compressed', 'expanded'] as const) {
      for (let i = 0; i < 500; i += 1) {
        const out = generateAddress(opts({ kind: 'ipv6', ipv6Scope: 'global', ipv6Style: style }));
        expect(parseIpv6(out).value >> 125n).toBe(1n);
        if (style === 'expanded') expect(out).toMatch(/^([0-9a-f]{4}:){7}[0-9a-f]{4}$/);
        else expect(out).not.toMatch(/(^|:)0[0-9a-f]/);
      }
    }
  });

  it('yields 500 public IPv4 addresses quickly with the real generator', () => {
    const start = performance.now();
    for (let i = 0; i < 500; i += 1) {
      const out = generateAddress(opts({ ipv4Scope: 'public' }));
      expect(classifyIpv4(parseIpv4(out)).kind).toBe('public');
    }
    expect(performance.now() - start).toBeLessThan(2000);
  });

  it('keeps uppercase IPv6 within the block with the prefix appended', () => {
    const out = generateAddress(
      opts({
        kind: 'ipv6',
        ipv6Scope: 'cidr',
        ipv6Cidr: 'FD12:3456:789A::/48',
        appendPrefix: true,
        uppercase: true,
      }),
    );
    expect(out).toMatch(/^FD12:3456:789A:[0-9A-F:]*\/48$/);
  });

  it('refuses hostile IPv6 block text', () => {
    expect(() => parseIpv6Cidr('2001:db8::/48/48')).toThrow();
    expect(() => parseIpv6Cidr('2001:db8::/４８')).toThrow();
    expect(() => parseIpv6Cidr('2001:db8::/1e2')).toThrow();
    expect(() => parseIpv6Cidr('a'.repeat(10_000) + '/64')).toThrow();
  });
});
