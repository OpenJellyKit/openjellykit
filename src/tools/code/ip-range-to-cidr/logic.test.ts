import { describe, expect, it } from 'vitest';
import { calculate, coverRange } from './logic';

const cidrs = (start: string, end: string) => coverRange(start, end).map((row) => row.cidr);

describe('coverRange', () => {
  it('matches a hand-worked range', () => {
    expect(cidrs('192.168.1.10', '192.168.1.99')).toEqual([
      '192.168.1.10/31',
      '192.168.1.12/30',
      '192.168.1.16/28',
      '192.168.1.32/27',
      '192.168.1.64/27',
      '192.168.1.96/30',
    ]);
  });

  it('gives each block its first and last address', () => {
    expect(coverRange('10.0.0.5', '10.0.0.8')).toEqual([
      { cidr: '10.0.0.5/32', first: '10.0.0.5', last: '10.0.0.5', size: 1 },
      { cidr: '10.0.0.6/31', first: '10.0.0.6', last: '10.0.0.7', size: 2 },
      { cidr: '10.0.0.8/32', first: '10.0.0.8', last: '10.0.0.8', size: 1 },
    ]);
  });

  it('crosses octet boundaries', () => {
    expect(cidrs('10.0.0.255', '10.0.1.0')).toEqual(['10.0.0.255/32', '10.0.1.0/32']);
    expect(cidrs('172.16.0.0', '172.31.255.255')).toEqual(['172.16.0.0/12']);
  });

  it('handles the single address and the whole space', () => {
    expect(cidrs('8.8.8.8', '8.8.8.8')).toEqual(['8.8.8.8/32']);
    expect(cidrs('0.0.0.0', '255.255.255.255')).toEqual(['0.0.0.0/0']);
    expect(cidrs('0.0.0.1', '255.255.255.254')).toHaveLength(62);
  });

  it('reports bad input in words', () => {
    expect(() => coverRange('10.0.0.9', '10.0.0.1')).toThrow(
      'The last address comes before the first.',
    );
    expect(() => coverRange('', '10.0.0.1')).toThrow('Enter an IPv4 address');
    expect(() => coverRange('10.0.0.1', '10.0.0.256')).toThrow('256 is larger than 255');
    expect(() => coverRange('10.0.0.1', '10.0.0.1/24')).toThrow('is not an IPv4 address');
    expect(() => coverRange('🙂', '10.0.0.1')).toThrow('“🙂” is not an IPv4 address.');
  });
});

describe('calculate', () => {
  it('summarises and lists the blocks', () => {
    const result = calculate({ start: '192.168.1.10', end: '192.168.1.99' });
    expect(result.summary?.text).toBe('6 blocks cover 90 addresses exactly');
    const code = result.sections.find((section) => section.kind === 'code');
    expect(code?.kind === 'code' && code.text.split('\n')).toHaveLength(6);
    const table = result.sections.find((section) => section.kind === 'table');
    expect(table?.kind === 'table' && table.rows[0]).toEqual([
      '192.168.1.10/31',
      '192.168.1.10',
      '192.168.1.11',
      '2',
    ]);
  });

  it('says so when the range is one block', () => {
    expect(calculate({ start: '10.0.0.0', end: '10.255.255.255' }).summary?.text).toBe(
      'The range is exactly one block: 10.0.0.0/8',
    );
    expect(calculate({ start: '0.0.0.0', end: '255.255.255.255' }).sections[0]).toEqual({
      kind: 'stats',
      stats: [
        { label: 'Blocks', value: '1' },
        { label: 'Addresses', value: '4,294,967,296' },
      ],
    });
  });
});
