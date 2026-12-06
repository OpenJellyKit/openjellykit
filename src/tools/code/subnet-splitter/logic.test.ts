import { describe, expect, it } from 'vitest';
import type { Readout } from '@/lib/readout';
import { calculate, LIST_LIMIT, splitNetwork } from './logic';
import type { Inputs } from './options';

const input = (overrides: Partial<Inputs>): Inputs => ({
  network: '10.20.0.0/16',
  by: 'count',
  count: 4,
  newPrefix: 24,
  ...overrides,
});
const notes = (readout: Readout) =>
  readout.sections.flatMap((item) => (item.kind === 'note' ? [item.text] : []));

describe('splitNetwork by count', () => {
  it('splits a /16 into four /18s', () => {
    const split = splitNetwork(input({}));
    expect(split.newPrefix).toBe(18);
    expect(split.subnets).toEqual([
      {
        cidr: '10.20.0.0/18',
        first: '10.20.0.1',
        last: '10.20.63.254',
        broadcast: '10.20.63.255',
        usable: 16382,
      },
      {
        cidr: '10.20.64.0/18',
        first: '10.20.64.1',
        last: '10.20.127.254',
        broadcast: '10.20.127.255',
        usable: 16382,
      },
      {
        cidr: '10.20.128.0/18',
        first: '10.20.128.1',
        last: '10.20.191.254',
        broadcast: '10.20.191.255',
        usable: 16382,
      },
      {
        cidr: '10.20.192.0/18',
        first: '10.20.192.1',
        last: '10.20.255.254',
        broadcast: '10.20.255.255',
        usable: 16382,
      },
    ]);
    expect(split.unused).toBe(0);
  });

  it('rounds a count up to the next power of two and reports the rest', () => {
    const split = splitNetwork(input({ network: '192.168.0.0/24', count: 5 }));
    expect(split.newPrefix).toBe(27);
    expect(split.subnets.map((subnet) => subnet.cidr)).toEqual([
      '192.168.0.0/27',
      '192.168.0.32/27',
      '192.168.0.64/27',
      '192.168.0.96/27',
      '192.168.0.128/27',
    ]);
    expect(split.unused).toBe(3);
    expect(split.firstUnused).toBe('192.168.0.160');
  });

  it('handles one subnet and one address per subnet', () => {
    expect(splitNetwork(input({ count: 1 })).subnets.map((x) => x.cidr)).toEqual(['10.20.0.0/16']);
    const hosts = splitNetwork(input({ network: '10.0.0.0/30', count: 4 }));
    expect(hosts.newPrefix).toBe(32);
    expect(hosts.subnets.map((x) => x.cidr)).toEqual([
      '10.0.0.0/32',
      '10.0.0.1/32',
      '10.0.0.2/32',
      '10.0.0.3/32',
    ]);
    expect(hosts.subnets[0]?.broadcast).toBe('');
  });

  it('refuses counts that cannot work', () => {
    expect(() => splitNetwork(input({ count: 0 }))).toThrow('Ask for at least one subnet.');
    expect(() => splitNetwork(input({ count: 2.5 }))).toThrow('must be a whole number');
    expect(() => splitNetwork(input({ count: Number.NaN }))).toThrow('must be a whole number');
    expect(() => splitNetwork(input({ network: '10.0.0.0/30', count: 5 }))).toThrow(
      '10.0.0.0/30 cannot hold 5 subnets: it has room for at most 4, one per address.',
    );
  });
});

describe('splitNetwork by prefix', () => {
  it('lists every subnet of the new prefix', () => {
    const split = splitNetwork(input({ network: '172.16.0.0/22', by: 'prefix', newPrefix: 24 }));
    expect(split.count).toBe(4);
    expect(split.subnets.map((x) => x.cidr)).toEqual([
      '172.16.0.0/24',
      '172.16.1.0/24',
      '172.16.2.0/24',
      '172.16.3.0/24',
    ]);
  });

  it('caps the list but counts them all', () => {
    const split = splitNetwork(input({ network: '10.0.0.0/8', by: 'prefix', newPrefix: 30 }));
    expect(split.count).toBe(4194304);
    expect(split.subnets).toHaveLength(LIST_LIMIT);
    expect(split.subnets.at(-1)?.cidr).toBe('10.0.15.252/30');
    const huge = splitNetwork(input({ network: '0.0.0.0/0', by: 'prefix', newPrefix: 32 }));
    expect(huge.count).toBe(2 ** 32);
    expect(huge.subnets).toHaveLength(LIST_LIMIT);
  });

  it('refuses a shorter prefix', () => {
    expect(() => splitNetwork(input({ by: 'prefix', newPrefix: 8 }))).toThrow(
      'A /8 is larger than 10.20.0.0/16.',
    );
    expect(() => splitNetwork(input({ by: 'prefix', newPrefix: 33 }))).toThrow(
      'whole number from 0 to 32',
    );
  });
});

describe('calculate', () => {
  it('clears host bits and says so', () => {
    const result = calculate(input({ network: '10.20.5.9/16' }));
    expect(result.summary?.text).toBe('4 subnets of /18 in 10.20.0.0/16');
    expect(notes(result)[0]).toBe(
      '10.20.5.9 has host bits set, so the split starts from its network, 10.20.0.0/16.',
    );
  });

  it('notes truncation and leftovers', () => {
    expect(
      notes(calculate(input({ network: '10.0.0.0/8', by: 'prefix', newPrefix: 30 }))),
    ).toContain(
      'Showing the first 1,024 of 4,194,304 subnets. The rest continue in the same steps.',
    );
    expect(notes(calculate(input({ network: '192.168.0.0/24', count: 3 })))[0]).toContain(
      'One more of the same size is left unallocated, at 192.168.0.192.',
    );
    expect(notes(calculate(input({ network: '192.168.0.0/24', count: 5 })))[0]).toContain(
      '3 more subnets of the same size are left unallocated, starting at 192.168.0.160.',
    );
  });

  it('reports a bad network in words', () => {
    expect(() => calculate(input({ network: '' }))).toThrow('Enter an address with a prefix');
    expect(() => calculate(input({ network: '10.0.0.0' }))).toThrow('Add a prefix length');
  });
});

describe('boundaries', () => {
  it('splits the whole address space into single addresses without freezing', () => {
    const split = splitNetwork(input({ network: '0.0.0.0/0', count: 2 ** 32 }));
    expect(split.newPrefix).toBe(32);
    expect(split.subnets).toHaveLength(LIST_LIMIT);
    expect(split.unused).toBe(0);
  });

  it('leaves the right space unused for a count that is not a power of two', () => {
    const split = splitNetwork(input({ network: '192.168.1.0/24', count: 5 }));
    expect(split.newPrefix).toBe(27);
    expect(split.unused).toBe(3);
    expect(split.firstUnused).toBe('192.168.1.160');
    expect(split.subnets.at(-1)?.cidr).toBe('192.168.1.128/27');
  });

  it('refuses more subnets than addresses, and a NaN prefix', () => {
    expect(() => splitNetwork(input({ network: '10.0.0.0/31', count: 3 }))).toThrow();
    expect(() => splitNetwork(input({ by: 'prefix', newPrefix: Number.NaN }))).toThrow();
  });
});
