import { describe, expect, it } from 'vitest';
import { defaultValues } from '@/lib/fields';
import { apply, binary, calculate, hex, parseWhole, toBits } from './logic';
import { fields, type Inputs } from './options';

const base = defaultValues(fields);
const run = (inputs: Partial<Inputs>) => calculate({ ...base, ...inputs });
const result = (inputs: Partial<Inputs>) => {
  const [stats] = run(inputs).sections;
  return stats?.kind === 'stats' ? stats.stats.map((stat) => stat.value) : [];
};

describe('parseWhole', () => {
  it('reads every base, signs and separators', () => {
    expect(parseWhole('202', 'a')).toBe(202n);
    expect(parseWhole('0xCA', 'a')).toBe(202n);
    expect(parseWhole('0X1f', 'a')).toBe(31n);
    expect(parseWhole('0b1100_1010', 'a')).toBe(202n);
    expect(parseWhole('0o312', 'a')).toBe(202n);
    expect(parseWhole('1 000 000', 'a')).toBe(1_000_000n);
    expect(parseWhole('-5', 'a')).toBe(-5n);
    expect(parseWhole('−5', 'a')).toBe(-5n);
    expect(parseWhole('+7', 'a')).toBe(7n);
    expect(parseWhole('-0x10', 'a')).toBe(-16n);
  });

  it('refuses everything else', () => {
    expect(() => parseWhole('', 'Value a')).toThrow('Value a is empty.');
    expect(() => parseWhole('  ', 'Value a')).toThrow('Value a is empty.');
    for (const bad of ['FF', '0b102', '0x', '1.5', '_1', '1__0', '1_', '0o8', '1e3', '٣', '🔢']) {
      expect(() => parseWhole(bad, 'Value a')).toThrow(
        `Value a: “${bad}” is not a whole number this tool can read.`,
      );
    }
  });
});

describe('toBits', () => {
  it('stores negatives in two’s complement and checks the range', () => {
    expect(toBits(-1n, 8, 'a')).toBe(255n);
    expect(toBits(-128n, 8, 'a')).toBe(128n);
    expect(toBits(255n, 8, 'a')).toBe(255n);
    expect(() => toBits(256n, 8, 'Value a')).toThrow(
      'Value a does not fit in 8 bits: use a value from -128 to 255.',
    );
    expect(() => toBits(-129n, 8, 'Value a')).toThrow('does not fit in 8 bits');
    expect(toBits(-1n, 128, 'a')).toBe((1n << 128n) - 1n);
  });
});

describe('apply', () => {
  const a = 0xcan;
  it('combines bits', () => {
    expect(apply('and', a, 0x0fn, 8)).toBe(0x0an);
    expect(apply('or', a, 0x0fn, 8)).toBe(0xcfn);
    expect(apply('xor', a, 0x0fn, 8)).toBe(0xc5n);
    expect(apply('nand', a, 0x0fn, 8)).toBe(0xf5n);
    expect(apply('nor', a, 0x0fn, 8)).toBe(0x30n);
    expect(apply('xnor', a, 0x0fn, 8)).toBe(0x3an);
    expect(apply('not', 5n, 0n, 8)).toBe(250n);
    expect(apply('not', 5n, 0n, 32)).toBe(4_294_967_290n);
  });

  it('shifts and rotates', () => {
    expect(apply('shl', a, 1n, 8)).toBe(0x94n);
    expect(apply('shr', a, 1n, 8)).toBe(0x65n);
    expect(apply('sar', a, 1n, 8)).toBe(0xe5n);
    expect(apply('sar', a, 8n, 8)).toBe(0xffn);
    expect(apply('sar', 0x4an, 8n, 8)).toBe(0n);
    expect(apply('shr', a, 8n, 8)).toBe(0n);
    expect(apply('shl', a, 8n, 8)).toBe(0n);
    expect(apply('rol', a, 1n, 8)).toBe(0x95n);
    expect(apply('ror', a, 1n, 8)).toBe(0x65n);
    expect(apply('rol', a, 8n, 8)).toBe(a);
    expect(apply('ror', a, 0n, 8)).toBe(a);
    expect(apply('rol', 1n << 127n, 1n, 128)).toBe(1n);
  });

  it('matches JavaScript’s own 32-bit operators', () => {
    const x = 0xdeadbeef;
    const y = 0x0ff0f00f;
    const u = (n: number) => BigInt(n >>> 0);
    expect(apply('and', u(x), u(y), 32)).toBe(u(x & y));
    expect(apply('or', u(x), u(y), 32)).toBe(u(x | y));
    expect(apply('xor', u(x), u(y), 32)).toBe(u(x ^ y));
    expect(apply('not', u(x), 0n, 32)).toBe(u(~x));
    for (const n of [0, 1, 7, 31]) {
      expect(apply('shl', u(x), BigInt(n), 32)).toBe(u(x << n));
      expect(apply('sar', u(x), BigInt(n), 32)).toBe(u(x >> n));
      expect(apply('shr', u(x), BigInt(n), 32)).toBe(BigInt(x >>> n));
    }
  });
});

describe('calculate', () => {
  it('shows the default AND in every base with the working', () => {
    expect(result({})).toEqual(['0x0A', '10', '10']);
    const readout = run({});
    expect(readout.summary?.text).toBe('0xCA AND 0x0F = 0x0A');
    const working = readout.sections.find((section) => section.kind === 'code');
    expect(working?.kind === 'code' && working.text).toBe(
      '      a  1100 1010\n      b  0000 1111\n    AND  0000 1010',
    );
    const rows = readout.sections.find((section) => section.kind === 'rows');
    expect(rows?.kind === 'rows' && rows.rows.map((row) => row.value)).toEqual([
      '0b00001010',
      '0x0A',
      '0o12',
      '10',
      '10',
      '2 of 8',
    ]);
  });

  it('shows signed and unsigned readings', () => {
    expect(result({ operation: 'or' })).toEqual(['0xCF', '207', '-49']);
    expect(result({ operation: 'not', a: '0', width: '128' })).toEqual([
      `0x${'F'.repeat(32)}`,
      '340282366920938463463374607431768211455',
      '-1',
    ]);
    expect(result({ operation: 'not', a: '5', width: '32' })).toEqual([
      '0xFFFFFFFA',
      '4294967290',
      '-6',
    ]);
  });

  it('shifts by the places field', () => {
    const readout = run({ operation: 'sar', places: '1' });
    expect(readout.summary?.text).toBe('0xCA >> 1 = 0xE5');
    const working = readout.sections.find((section) => section.kind === 'code');
    expect(working?.kind === 'code' && working.text).toBe('      a  1100 1010\n   >> 1  1110 0101');
    expect(run({ operation: 'not' }).summary?.text).toBe('NOT 0xCA = 0x35');
  });

  it('refuses bad shifts and values', () => {
    expect(() => run({ operation: 'shl', places: '9' })).toThrow('Shift by 0 to 8 places.');
    expect(() => run({ operation: 'shl', places: '-1' })).toThrow('Shift by 0 to 8 places.');
    expect(() => run({ operation: 'shl', places: '' })).toThrow('Places (b) is empty.');
    expect(() => run({ a: '300' })).toThrow('Value a does not fit in 8 bits');
    expect(() => run({ b: '0x1FF' })).toThrow('Value b does not fit in 8 bits');
    expect(() => run({ a: '9'.repeat(200), width: '128' })).toThrow('does not fit in 128 bits');
  });
});

describe('formatting', () => {
  it('groups binary in fours and pads hex to the width', () => {
    expect(binary(10n, 8)).toBe('0000 1010');
    expect(binary(1n, 16)).toBe('0000 0000 0000 0001');
    expect(hex(10n, 16)).toBe('0x000A');
  });
});
