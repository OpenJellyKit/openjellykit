import { describe, expect, it } from 'vitest';
import type { ReadoutSection } from '@/lib/readout';
import { allEncodings, decodeValue, generateBytes } from './logic';

const fixed = (count: number) => new Uint8Array(count).map((_, index) => (index * 37 + 250) % 256);

function rowsOf(value: string, encoding: 'hex' | 'base64' | 'base64url') {
  const readout = allEncodings(value, encoding);
  const section = readout?.sections.find(
    (part): part is Extract<ReadoutSection, { kind: 'rows' }> => part.kind === 'rows',
  );
  return Object.fromEntries((section?.rows ?? []).map((row) => [row.label, row.value]));
}

describe('generateBytes', () => {
  it('encodes in each format, agreeing with node:buffer', () => {
    const bytes = fixed(33);
    const buffer = Buffer.from(bytes);
    expect(generateBytes({ bytes: 33, encoding: 'hex' }, () => bytes)).toBe(buffer.toString('hex'));
    expect(generateBytes({ bytes: 33, encoding: 'base64' }, () => bytes)).toBe(
      buffer.toString('base64'),
    );
    expect(generateBytes({ bytes: 33, encoding: 'base64url' }, () => bytes)).toBe(
      buffer.toString('base64url'),
    );
  });

  it('has known answers for one byte', () => {
    const one = () => new Uint8Array([0xfb]);
    expect(generateBytes({ bytes: 1, encoding: 'hex' }, one)).toBe('fb');
    expect(generateBytes({ bytes: 1, encoding: 'base64' }, one)).toBe('+w==');
    expect(generateBytes({ bytes: 1, encoding: 'base64url' }, one)).toBe('-w');
  });

  it('makes exactly the bytes asked for, at both ends of the range', () => {
    expect(generateBytes({ bytes: 1, encoding: 'hex' })).toMatch(/^[0-9a-f]{2}$/);
    expect(decodeValue(generateBytes({ bytes: 4096, encoding: 'base64' }), 'base64')).toHaveLength(
      4096,
    );
    expect(generateBytes({ bytes: 32, encoding: 'base64url' })).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('makes different values each time', () => {
    const values = new Set(
      Array.from({ length: 50 }, () => generateBytes({ bytes: 16, encoding: 'hex' })),
    );
    expect(values.size).toBe(50);
  });

  it('refuses sizes outside the range', () => {
    for (const bytes of [0, 4097, 1.5, -8]) {
      expect(() => generateBytes({ bytes, encoding: 'hex' })).toThrow(
        'Choose a size from 1 to 4096 bytes.',
      );
    }
  });
});

describe('allEncodings', () => {
  it('re-expresses the value in all three encodings', () => {
    const buffer = Buffer.from(fixed(20));
    const expected = {
      Hex: buffer.toString('hex'),
      Base64: buffer.toString('base64'),
      Base64URL: buffer.toString('base64url'),
    };
    expect(rowsOf(buffer.toString('hex'), 'hex')).toEqual(expected);
    expect(rowsOf(buffer.toString('base64'), 'base64')).toEqual(expected);
    expect(rowsOf(buffer.toString('base64url'), 'base64url')).toEqual(expected);
  });

  it('states the size in bytes and bits', () => {
    const note = allEncodings('00'.repeat(32), 'hex')?.sections[0];
    expect(note).toEqual({
      kind: 'note',
      tone: 'neutral',
      text: '32 bytes, 256 bits of randomness.',
    });
  });

  it('uses the singular for one byte and thousands separators', () => {
    expect(allEncodings('ff', 'hex')?.sections[0]).toMatchObject({
      text: '1 byte, 8 bits of randomness.',
    });
    expect(allEncodings('00'.repeat(4096), 'hex')?.sections[0]).toMatchObject({
      text: '4,096 bytes, 32,768 bits of randomness.',
    });
  });

  it('returns null for a value that is not in the stated encoding', () => {
    expect(allEncodings('+w==', 'hex')).toBeNull();
    expect(allEncodings('not base64!', 'base64')).toBeNull();
  });
});
