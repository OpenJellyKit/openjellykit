import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  checksumLine,
  joinParts,
  orderParts,
  parseChecksums,
  partBytes,
  partName,
  sha256Hex,
  splitFile,
  type NamedBlob,
} from './logic';
import type { Options } from './options';
import { s } from './strings';

const file = (name: string, content: Uint8Array | string): NamedBlob =>
  new File([content as BlobPart], name);
const options = (patch: Partial<Options> = {}): Options => ({
  mode: 'split',
  size: 1,
  unit: 'kb',
  checksum: true,
  ...patch,
});
const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());
const hex = (data: Uint8Array | string) => createHash('sha256').update(data).digest('hex');

function pattern(length: number): Uint8Array {
  const out = new Uint8Array(length);
  for (let i = 0; i < length; i++) out[i] = (i * 31 + 7) % 256;
  return out;
}

describe('sizes and names', () => {
  it('converts units in powers of 1024', () => {
    expect(partBytes({ size: 1, unit: 'kb' })).toBe(1024);
    expect(partBytes({ size: 100, unit: 'mb' })).toBe(104_857_600);
    expect(partBytes({ size: 4, unit: 'gb' })).toBe(4 * 1024 ** 3);
    expect(partBytes({ size: 2.7, unit: 'kb' })).toBe(2048);
  });

  it('pads part numbers to three digits, or more when needed', () => {
    expect(partName('a.zip', 1, 5)).toBe('a.zip.001');
    expect(partName('a.zip', 12, 1200)).toBe('a.zip.0012');
  });
});

describe('sha256Hex', () => {
  it('matches node:crypto across slices and blobs', async () => {
    const data = pattern(9 * 1024 * 1024 + 3);
    expect(await sha256Hex([new Blob([data as BlobPart])], 'x')).toBe(hex(data));
    const parts = [data.subarray(0, 5), data.subarray(5)].map((p) => new Blob([p as BlobPart]));
    expect(await sha256Hex(parts, 'x')).toBe(hex(data));
  });

  it('hashes nothing to the published empty digest', async () => {
    expect(await sha256Hex([], 'x')).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
  });
});

describe('splitFile', () => {
  it('cuts exact parts and a sha256sum line', async () => {
    const data = pattern(2500);
    const out = await splitFile(file('photo.jpg', data), options());
    expect(out.map((o) => o.name)).toEqual([
      'photo.jpg.001',
      'photo.jpg.002',
      'photo.jpg.003',
      'photo.jpg.sha256',
    ]);
    expect(out.slice(0, 3).map((o) => o.blob.size)).toEqual([1024, 1024, 452]);
    expect(await out[3]!.blob.text()).toBe(`${hex(data)}  photo.jpg\n`);
  });

  it('leaves out the checksum when asked', async () => {
    const out = await splitFile(file('a', pattern(3000)), options({ checksum: false }));
    expect(out).toHaveLength(3);
  });

  it('keeps a Unicode name', async () => {
    const out = await splitFile(file('résumé 🦊.pdf', pattern(2048)), options());
    expect(out[0]!.name).toBe('résumé 🦊.pdf.001');
    expect(out).toHaveLength(3);
  });

  it('refuses an empty file, a file of one part, and too many parts', async () => {
    await expect(splitFile(file('e', ''), options())).rejects.toThrow(s.emptyFile('e'));
    await expect(splitFile(file('one', pattern(1024)), options())).rejects.toThrow(
      s.notLarger('one'),
    );
    const huge = { name: 'big', size: 20_000 * 1024, slice: () => new Blob() } as never;
    await expect(splitFile(huge, options())).rejects.toThrow(s.tooManyParts('big', '20,000'));
  });

  it('stops when cancelled', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      splitFile(file('a', pattern(5000)), options(), { signal: controller.signal }),
    ).rejects.toThrow();
  });
});

describe('orderParts', () => {
  const part = (name: string) => file(name, 'x');

  it('sorts numbered parts and names the result after them', () => {
    const { parts, name } = orderParts(
      [
        'v.mp4.010',
        'v.mp4.002',
        'v.mp4.001',
        ...Array.from({ length: 7 }, (_, i) => `v.mp4.00${i + 3}`),
      ].map(part),
    );
    expect(name).toBe('v.mp4');
    expect(parts.map((p) => p.name).slice(0, 3)).toEqual(['v.mp4.001', 'v.mp4.002', 'v.mp4.003']);
    expect(parts.at(-1)!.name).toBe('v.mp4.010');
  });

  it('accepts .part1 names and numbering from zero', () => {
    expect(orderParts(['a.part2', 'a.part1'].map(part)).name).toBe('a');
    expect(orderParts(['b.000', 'b.001'].map(part)).parts[0]!.name).toBe('b.000');
  });

  it('names a missing part, a repeated part and mixed sets', () => {
    expect(() => orderParts(['a.001', 'a.003'].map(part))).toThrow(s.missingPart('a.002'));
    expect(() => orderParts(['a.002', 'a.003'].map(part))).toThrow(s.missingPart('a.001'));
    expect(() => orderParts(['a.001', 'a.01', 'a.002'].map(part))).toThrow(s.duplicatePart('a.01'));
    expect(() => orderParts(['a.001', 'b.002'].map(part))).toThrow(s.mixedSets);
  });

  it('keeps the given order for names that are not numbered', () => {
    const { parts, name } = orderParts(['second.bin', 'first.bin'].map(part));
    expect(parts.map((p) => p.name)).toEqual(['second.bin', 'first.bin']);
    expect(name).toBe('second-joined.bin');
  });

  it('refuses nothing to join', () => {
    expect(() => orderParts([])).toThrow(s.noParts);
  });

  it('is not fooled by a part called __proto__', () => {
    expect(orderParts(['__proto__.001', '__proto__.002'].map(part)).name).toBe('__proto__');
  });
});

describe('parseChecksums', () => {
  it('reads GNU and BSD lines', () => {
    const h = 'A'.repeat(64);
    const map = parseChecksums(
      `${h}  a b.txt\r\n${'b'.repeat(64)} *bin.dat\nSHA256 (c) = ${'c'.repeat(64)}\nnoise`,
    );
    expect(map.get('a b.txt')).toBe('a'.repeat(64));
    expect(map.get('bin.dat')).toBe('b'.repeat(64));
    expect(map.get('c')).toBe('c'.repeat(64));
    expect(map.size).toBe(3);
  });
});

describe('joinParts', () => {
  it('rebuilds the original from split output, verifying it', async () => {
    const data = pattern(10_000);
    const split = await splitFile(file('data.bin', data), options({ size: 3 }));
    const files = split.reverse().map((o) => new File([o.blob], o.name));
    const out = await joinParts(files);
    expect(out).toHaveLength(1);
    expect(out[0]!.name).toBe('data.bin');
    expect(await bytesOf(out[0]!.blob)).toEqual(data);
  });

  it('adds a checksum of the result when none was given', async () => {
    const out = await joinParts([file('x.001', 'hello '), file('x.002', 'world')]);
    expect(out.map((o) => o.name)).toEqual(['x', 'x.sha256']);
    expect(await out[0]!.blob.text()).toBe('hello world');
    expect(await out[1]!.blob.text()).toBe(checksumLine(hex('hello world'), 'x'));
  });

  it('refuses a result that does not match its checksum', async () => {
    const sum = file('x.sha256', checksumLine(hex('hello world'), 'x'));
    await expect(joinParts([file('x.001', 'hello '), file('x.002', 'w0rld'), sum])).rejects.toThrow(
      s.checksumMismatch('x'),
    );
  });

  it('uses the only line of a checksum file whatever its name', async () => {
    const sum = file('other.sha256', checksumLine(hex('ab'), 'renamed'));
    const out = await joinParts([file('y.001', 'a'), file('y.002', 'b'), sum]);
    expect(out).toHaveLength(1);
  });

  it('says when the checksum file has no line for the result', async () => {
    const sum = file('s.sha256', `${checksumLine(hex('1'), 'p')}${checksumLine(hex('2'), 'q')}`);
    await expect(joinParts([file('y.001', 'a'), file('y.002', 'b'), sum])).rejects.toThrow(
      s.checksumNotFound('y'),
    );
  });

  it('refuses a checksum file on its own', async () => {
    await expect(joinParts([file('x.sha256', 'abc')])).rejects.toThrow(s.noParts);
  });
});
