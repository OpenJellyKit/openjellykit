import { describe, expect, it } from 'vitest';
import type { Readout } from '@/lib/readout';
import { calculate, readAnyIpv4 } from './logic';

const forms = (readout: Readout): Record<string, string> => {
  const section = readout.sections[0];
  if (section?.kind !== 'rows') throw new Error('no rows');
  return Object.fromEntries(section.rows.map((row) => [row.label, row.value]));
};

describe('readAnyIpv4', () => {
  it('reads every form of 192.168.0.1 to the same value', () => {
    const inputs: [string, string][] = [
      ['192.168.0.1', 'dotted'],
      ['3232235521', 'integer'],
      ['0xC0A80001', 'hex'],
      ['0xc0a80001', 'hex'],
      ['11000000.10101000.00000000.00000001', 'binary'],
      ['11000000101010000000000000000001', 'binary'],
      ['0b11000000101010000000000000000001', 'binary'],
      ['1100 0000 1010 1000 0000 0000 0000 0001', 'binary'],
      ['::ffff:192.168.0.1', 'mapped'],
      ['::ffff:c0a8:1', 'mapped'],
      ['0:0:0:0:0:ffff:c0a8:0001', 'mapped'],
      ['[::FFFF:C0A8:1]', 'mapped'],
    ];
    for (const [text, form] of inputs) {
      expect(readAnyIpv4(text)).toEqual({ value: 3232235521, form });
    }
  });

  it('handles the ends of the range', () => {
    expect(readAnyIpv4('0').value).toBe(0);
    expect(readAnyIpv4('4294967295').value).toBe(4294967295);
    expect(readAnyIpv4('0xFFFFFFFF').value).toBe(4294967295);
    expect(readAnyIpv4('0x1').value).toBe(1);
    expect(readAnyIpv4('::ffff:0.0.0.0').value).toBe(0);
  });

  it('explains what it cannot read', () => {
    expect(() => readAnyIpv4('  ')).toThrow('Enter an IPv4 address in any of its forms.');
    expect(() => readAnyIpv4('4294967296')).toThrow('is larger than 4,294,967,295');
    expect(() => readAnyIpv4('0x100000000')).toThrow('at most eight digits');
    expect(() => readAnyIpv4('0b101')).toThrow('This has 3.');
    expect(() => readAnyIpv4('110000001010100000000000000000011')).toThrow('This has 33.');
    expect(() => readAnyIpv4('2001:db8::1')).toThrow('not an IPv4-mapped one');
    expect(() => readAnyIpv4('C0A80001')).toThrow('is not a form this tool recognises');
    expect(() => readAnyIpv4('東京')).toThrow('“東京” is not a form this tool recognises');
    expect(() => readAnyIpv4('192.168.0.256')).toThrow('256 is larger than 255');
    expect(() => readAnyIpv4('0b1100000010101000000000000000000x')).toThrow('recognises');
  });
});

describe('calculate', () => {
  it('shows every form', () => {
    const result = calculate({ address: '3232235521' });
    expect(result.summary?.text).toBe('192.168.0.1 · Private (RFC 1918)');
    expect(forms(result)).toEqual({
      'Dotted decimal': '192.168.0.1',
      Integer: '3232235521',
      Hexadecimal: '0xC0A80001',
      Binary: '11000000.10101000.00000000.00000001',
      'IPv4-mapped IPv6': '::ffff:192.168.0.1',
      'IPv4-mapped IPv6 (hex)': '::ffff:c0a8:1',
      'IPv4-mapped IPv6 (expanded)': '0000:0000:0000:0000:0000:ffff:c0a8:0001',
      'Reverse DNS name': '1.0.168.192.in-addr.arpa',
      'Address type': 'Private (RFC 1918)',
    });
    expect(result.sections[1]).toEqual({ kind: 'note', tone: 'info', text: 'Read as an integer' });
  });

  it('matches a public address worked by hand', () => {
    const result = forms(calculate({ address: '8.8.4.4' }));
    expect(result.Integer).toBe('134743044');
    expect(result.Hexadecimal).toBe('0x08080404');
    expect(result['Address type']).toBe('Public');
  });
});

describe('boundaries', () => {
  it('reads the extremes of every form', () => {
    expect(readAnyIpv4('4294967295')).toEqual({ value: 4294967295, form: 'integer' });
    expect(readAnyIpv4('0')).toEqual({ value: 0, form: 'integer' });
    expect(readAnyIpv4('0xFFFFFFFF')).toEqual({ value: 4294967295, form: 'hex' });
    expect(readAnyIpv4(`0b${'1'.repeat(32)}`)).toEqual({ value: 4294967295, form: 'binary' });
    expect(readAnyIpv4('1000000000')).toEqual({ value: 1e9, form: 'integer' });
    expect(readAnyIpv4('::FFFF:255.255.255.255')).toEqual({ value: 4294967295, form: 'mapped' });
  });

  it('refuses values past 32 bits and odd input', () => {
    expect(() => readAnyIpv4('4294967296')).toThrow();
    expect(() => readAnyIpv4('9'.repeat(400))).toThrow();
    expect(() => readAnyIpv4('0x100000000')).toThrow();
    expect(() => readAnyIpv4(`0b${'1'.repeat(33)}`)).toThrow();
    expect(() => readAnyIpv4('::1')).toThrow();
    expect(() => readAnyIpv4('١٢٣')).toThrow();
    expect(() => readAnyIpv4('-1')).toThrow();
  });
});
