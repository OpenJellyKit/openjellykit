import { describe, expect, it } from 'vitest';
import { parseIpv6 } from '@/engines/ip-address';
import type { Readout } from '@/lib/readout';
import { calculate, classifyIpv6, ipv6Range } from './logic';

function rows(readout: Readout, title: string): Record<string, string> {
  const section = readout.sections.find((item) => item.kind === 'rows' && item.title === title);
  if (section?.kind !== 'rows') return {};
  return Object.fromEntries(section.rows.map((row) => [row.label, row.value]));
}
const notes = (readout: Readout) =>
  readout.sections.flatMap((item) => (item.kind === 'note' ? [item.text] : []));

describe('classifyIpv6', () => {
  it.each([
    ['::', 'unspecified'],
    ['::1', 'loopback'],
    ['::2', 'reserved'],
    ['::ffff:10.0.0.1', 'mapped'],
    ['64:ff9b::192.0.2.33', 'nat64'],
    ['64:ff9b:1:abcd::1', 'nat64'],
    ['100::42', 'discard'],
    ['2001:db8:ffff::1', 'documentation'],
    ['3fff:fff::1', 'documentation'],
    ['3fff:1000::1', 'global'],
    ['2001:0:4136:e378::1', 'teredo'],
    ['2002:c000:204::1', '6to4'],
    ['fd12:3456:789a::1', 'uniqueLocal'],
    ['fc00::1', 'uniqueLocal'],
    ['fe80::1', 'linkLocal'],
    ['febf:ffff::1', 'linkLocal'],
    ['fec0::1', 'reserved'],
    ['ff02::1', 'multicast'],
    ['2606:4700:4700::1111', 'global'],
    ['3fff:ffff:ffff:ffff:ffff:ffff:ffff:ffff', 'global'],
    ['4000::1', 'reserved'],
  ])('%s is %s', (address, kind) => {
    expect(classifyIpv6(parseIpv6(address).value)).toBe(kind);
  });
});

describe('ipv6Range', () => {
  it('works out a /64 and the edges', () => {
    const range = ipv6Range(parseIpv6('2001:db8:85a3::8a2e:370:7334').value, 64);
    expect(range.network).toBe(parseIpv6('2001:db8:85a3::').value);
    expect(range.last).toBe(parseIpv6('2001:db8:85a3:0:ffff:ffff:ffff:ffff').value);
    expect(range.size).toBe(2n ** 64n);
    expect(ipv6Range(5n, 128)).toEqual({ network: 5n, last: 5n, size: 1n });
    expect(ipv6Range(5n, 0)).toEqual({ network: 0n, last: 2n ** 128n - 1n, size: 2n ** 128n });
  });
});

describe('calculate', () => {
  it('shows the address in every form', () => {
    const result = calculate({ address: '2001:db8:85a3::8a2e:370:7334/64' });
    expect(result.summary?.text).toBe('2001:db8:85a3::8a2e:370:7334 · Documentation (not routed)');
    expect(rows(result, 'Address')).toEqual({
      Compressed: '2001:db8:85a3::8a2e:370:7334',
      Expanded: '2001:0db8:85a3:0000:0000:8a2e:0370:7334',
      'Address type': 'Documentation (not routed)',
      'Reverse DNS name':
        '4.3.3.7.0.7.3.0.e.2.a.8.0.0.0.0.0.0.0.0.3.a.5.8.8.b.d.0.1.0.0.2.ip6.arpa',
      'As an integer': '42540766452641154071740215577757643572',
    });
    expect(rows(result, 'Prefix')).toEqual({
      'Prefix length': '/64',
      Network: '2001:db8:85a3::/64',
      'First address': '2001:db8:85a3::',
      'Last address': '2001:db8:85a3:0:ffff:ffff:ffff:ffff',
      Addresses: '2^64 = 18,446,744,073,709,551,616',
      '/64 subnets': '2^0 = 1',
    });
    expect(notes(result)[0]).toBe(
      'The address has bits set after the prefix; the network it belongs to is 2001:db8:85a3::/64.',
    );
  });

  it('counts /64s in a /48 and stops at /64', () => {
    expect(rows(calculate({ address: '2001:db8:abcd::/48' }), 'Prefix')['/64 subnets']).toBe(
      '2^16 = 65,536',
    );
    expect(rows(calculate({ address: '2001:db8::/96' }), 'Prefix')['/64 subnets']).toBeUndefined();
    expect(rows(calculate({ address: '::/0' }), 'Prefix').Addresses).toBe(
      '2^128 = 340,282,366,920,938,463,463,374,607,431,768,211,456',
    );
  });

  it('works without a prefix and keeps a zone', () => {
    const result = calculate({ address: 'FE80::0202:B3FF:FE1E:8329%eth0' });
    expect(rows(result, 'Address')).toMatchObject({
      Compressed: 'fe80::202:b3ff:fe1e:8329',
      'Zone index': 'eth0',
      'Address type': 'Link-local',
    });
    expect(notes(result)).toEqual([
      'Add a prefix length, such as /64, to see the network and its range.',
    ]);
    expect(rows(calculate({ address: '::1/128' }), 'Prefix').Addresses).toBe('2^0 = 1');
  });

  it('reports bad input in words', () => {
    expect(() => calculate({ address: '' })).toThrow('Enter an IPv6 address');
    expect(() => calculate({ address: '2001:db8::/129' })).toThrow('“129” is not a prefix length.');
    expect(() => calculate({ address: '2001:db8::/' })).toThrow('“” is not a prefix length.');
    expect(() => calculate({ address: '2001:db8::/64/2' })).toThrow('“2” is not a prefix length.');
    expect(() => calculate({ address: '2001:db8::zz' })).toThrow('“zz” is not a valid group.');
    expect(() => calculate({ address: '192.168.0.1' })).toThrow('is not an IPv6 address');
  });
});

describe('boundaries', () => {
  it('handles /0 and /128', () => {
    expect(ipv6Range(5n, 0)).toEqual({ network: 0n, last: (1n << 128n) - 1n, size: 1n << 128n });
    expect(ipv6Range(5n, 128)).toEqual({ network: 5n, last: 5n, size: 1n });
    expect(() => calculate({ address: '::/0' })).not.toThrow();
  });

  it('reads brackets, a zone and spaces around the prefix', () => {
    const readout = calculate({ address: ' [fe80::1%eth0] / 64 ' });
    expect(readout.summary?.text).toContain('fe80::1');
    expect(() => calculate({ address: 'fe80::1%eth0/64' })).not.toThrow();
  });

  it('refuses bad prefixes', () => {
    expect(() => calculate({ address: '2001:db8::/129' })).toThrow();
    expect(() => calculate({ address: '2001:db8::/' })).toThrow();
    expect(() => calculate({ address: '2001:db8::/64/1' })).toThrow();
    expect(() => calculate({ address: '2001:db8::/-1' })).toThrow();
  });

  it('classifies the neighbours of special blocks', () => {
    expect(classifyIpv6(parseIpv6('2001:db9::').value)).toBe('global');
    expect(classifyIpv6(parseIpv6('2001:1::').value)).toBe('global');
    expect(classifyIpv6(parseIpv6('fbff::').value)).toBe('reserved');
    expect(classifyIpv6(parseIpv6('febf::1').value)).toBe('linkLocal');
    expect(classifyIpv6(parseIpv6('fec0::1').value)).toBe('reserved');
  });
});
