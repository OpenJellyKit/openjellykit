import { describe, expect, it } from 'vitest';
import { DETAIL_LIMIT, findPorts, lookup, ports } from './logic';
import { s } from './strings';

const numbers = (query: string, protocol: 'any' | 'tcp' | 'udp' = 'any') =>
  findPorts(query, protocol).map((entry) => entry.port);

describe('ports', () => {
  it('has complete, unique entries in order', () => {
    const all = ports();
    expect(all.length).toBeGreaterThan(100);
    expect(new Set(all.map((entry) => entry.port)).size).toBe(all.length);
    expect([...all].sort((a, b) => a.port - b.port)).toEqual(all);
    for (const entry of all) {
      expect(entry.port).toBeGreaterThan(0);
      expect(entry.port).toBeLessThanOrEqual(65535);
      expect(entry.name, String(entry.port)).not.toBe('');
      expect(entry.description.length, String(entry.port)).toBeGreaterThan(20);
    }
  });

  it('has no description without a port', () => {
    const keys = Object.keys(s).filter((key) => /^[nd]\d+$/.test(key));
    expect(keys.length).toBe(ports().length * 2);
  });

  it('knows the well-established assignments', () => {
    const byPort = new Map(ports().map((entry) => [entry.port, entry]));
    expect(byPort.get(22)?.name).toBe('SSH');
    expect(byPort.get(53)?.transport).toBe('both');
    expect(byPort.get(123)?.transport).toBe('udp');
    expect(byPort.get(443)?.name).toBe('HTTPS');
    expect(byPort.get(3306)?.name).toBe('MySQL');
    expect(byPort.get(5432)?.name).toBe('PostgreSQL');
    expect(byPort.get(3389)?.name).toBe('RDP');
    expect(byPort.get(6379)?.name).toBe('Redis');
  });
});

describe('findPorts', () => {
  it('matches a port or its first digits', () => {
    expect(numbers('22')).toEqual([22]);
    expect(numbers('33')).toEqual([3306, 3389]);
    expect(numbers('5432')).toEqual([5432]);
    expect(numbers('99999')).toEqual([]);
  });

  it('matches a range in either order', () => {
    expect(numbers('20-25')).toEqual([20, 21, 22, 23, 25]);
    expect(numbers('25 - 20')).toEqual([20, 21, 22, 23, 25]);
    expect(numbers('0-1023').every((port) => port <= 1023)).toBe(true);
    expect(numbers('60000-65535')).toEqual([]);
  });

  it('matches every word, ignoring case', () => {
    expect(numbers('SSH')).toContain(22);
    expect(numbers('postgres')).toEqual([5432]);
    expect(numbers('mail tls')).toEqual(expect.arrayContaining([465, 993, 995]));
    expect(numbers('nothing-like-this')).toEqual([]);
  });

  it('filters by protocol, keeping ports used over both', () => {
    const udp = numbers('', 'udp');
    expect(udp).toContain(123);
    expect(udp).toContain(53);
    expect(udp).not.toContain(22);
    const tcp = numbers('', 'tcp');
    expect(tcp).toContain(22);
    expect(tcp).not.toContain(123);
  });

  it('treats hostile and Unicode text as plain words', () => {
    expect(numbers('__proto__')).toEqual([]);
    expect(numbers('constructor')).toEqual([]);
    expect(numbers('日本語 😀')).toEqual([]);
    expect(numbers('a'.repeat(200))).toEqual([]);
  });
});

describe('lookup', () => {
  it('shows every port as a table when nothing is typed', () => {
    const readout = lookup({ query: '', protocol: 'any' });
    expect(readout.summary?.text).toBe(s.matches(ports().length, ports().length));
    expect(readout.sections[0]?.kind).toBe('table');
  });

  it('opens up a narrow search', () => {
    const readout = lookup({ query: '22', protocol: 'any' });
    expect(readout.sections.length).toBeLessThanOrEqual(DETAIL_LIMIT + 1);
    expect(readout.sections[0]).toMatchObject({ kind: 'rows', title: s.title(22, 'SSH') });
  });

  it('adds the well-known note for low ports only', () => {
    const low = lookup({ query: '443', protocol: 'any' });
    expect(low.sections.some((section) => section.kind === 'note')).toBe(true);
    const high = lookup({ query: '5432', protocol: 'any' });
    expect(high.sections.some((section) => section.kind === 'note')).toBe(false);
  });

  it('explains an empty result', () => {
    expect(lookup({ query: 'zzz', protocol: 'any' }).sections[0]).toMatchObject({
      text: s.noMatchHint,
    });
    expect(lookup({ query: '70000', protocol: 'any' }).sections[0]).toMatchObject({
      text: s.rangeAbove,
    });
  });
});

describe('review probes', () => {
  it('finds by prefix, range, words and protocol', () => {
    expect(numbers('33')).toEqual([3306, 3389]);
    expect(numbers('5000 - 5060')).toEqual([5000, 5060]);
    expect(numbers('5060-5000')).toEqual([5000, 5060]);
    expect(numbers('443', 'udp')).toEqual([443]);
    expect(numbers('22', 'udp')).toEqual([]);
    expect(numbers('POSTGRES')).toEqual([5432]);
    expect(numbers('70000')).toEqual([]);
    expect(lookup({ query: '70000', protocol: 'any' }).sections[0]).toMatchObject({
      text: s.rangeAbove,
    });
  });
});
