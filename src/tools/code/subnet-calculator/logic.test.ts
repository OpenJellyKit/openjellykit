import { describe, expect, it } from 'vitest';
import type { Readout, ReadoutRow } from '@/lib/readout';
import { calculate } from './logic';

function rows(readout: Readout, title: string): Record<string, string> {
  const section = readout.sections.find((item) => item.kind === 'rows' && item.title === title);
  if (section?.kind !== 'rows') throw new Error(`no ${title} section`);
  return Object.fromEntries(section.rows.map((row: ReadoutRow) => [row.label, row.value]));
}
const notes = (readout: Readout) =>
  readout.sections.flatMap((item) => (item.kind === 'note' ? [item.text] : []));

describe('calculate', () => {
  it('works out a /24 by hand', () => {
    const result = calculate({ address: '192.168.10.37/24' });
    expect(result.summary?.text).toBe('192.168.10.0/24: 254 usable hosts');
    expect(rows(result, 'Details')).toMatchObject({
      Address: '192.168.10.37',
      'Network address': '192.168.10.0/24',
      'Broadcast address': '192.168.10.255',
      Netmask: '255.255.255.0',
      'Wildcard mask': '0.0.0.255',
      'First usable host': '192.168.10.1',
      'Last usable host': '192.168.10.254',
      'Address type': 'Private (RFC 1918)',
      'Previous network': '192.168.9.0/24',
      'Next network': '192.168.11.0/24',
    });
    expect(rows(result, 'In binary').Netmask).toBe('11111111.11111111.11111111.00000000');
  });

  it('accepts a netmask instead of a prefix', () => {
    const result = calculate({ address: '172.16.77.200 255.255.224.0' });
    expect(result.summary?.text).toBe('172.16.64.0/19: 8,190 usable hosts');
    const stats = result.sections[0];
    expect(stats?.kind === 'stats' && stats.stats.map((stat) => stat.value)).toEqual([
      '8,190',
      '8,192',
      '/19',
    ]);
  });

  it('explains /31 and /32', () => {
    const p2p = calculate({ address: '10.0.0.0/31' });
    expect(p2p.summary?.text).toBe('10.0.0.0/31: 2 usable hosts');
    expect(notes(p2p).join(' ')).toContain('point-to-point');
    const host = calculate({ address: '8.8.8.8/32' });
    expect(host.summary?.text).toBe('8.8.8.8/32: 1 usable host');
    expect(rows(host, 'Details')['Address type']).toBe('Public');
  });

  it('handles the ends of the address space', () => {
    const all = calculate({ address: '0.0.0.0/0' });
    expect(rows(all, 'Details')['Previous network']).toBe('None');
    expect(rows(all, 'Details')['Next network']).toBe('None');
    expect(all.summary?.text).toBe('0.0.0.0/0: 4,294,967,294 usable hosts');
    const last = calculate({ address: '255.255.255.0/24' });
    expect(rows(last, 'Details')['Next network']).toBe('None');
  });

  it('warns about network and broadcast addresses', () => {
    expect(notes(calculate({ address: '10.1.0.0/16' }))[0]).toContain('network address');
    expect(notes(calculate({ address: '10.1.255.255/16' }))[0]).toContain('broadcast address');
  });

  it('names special-purpose blocks', () => {
    expect(notes(calculate({ address: '100.64.3.4/24' }))).toContain(
      'Shared address space (carrier-grade NAT): part of 100.64.0.0/10.',
    );
  });

  it('reports bad input in words', () => {
    expect(() => calculate({ address: '' })).toThrow('Enter an address with a prefix length');
    expect(() => calculate({ address: '10.0.0.1' })).toThrow('Add a prefix length');
    expect(() => calculate({ address: '10.0.0.1/40' })).toThrow('“40” is not a prefix length.');
    expect(() => calculate({ address: '10.0.0.1/255.255.0.255' })).toThrow('not a valid netmask');
    expect(() => calculate({ address: 'café/24' })).toThrow('“café” is not an IPv4 address.');
  });
});
