import { describe, expect, it } from 'vitest';
import { defaultParams, getOperation, runOperation, viewBytes } from './index';

// Its own file, so this process has run nothing larger before: the peak it measures is this test's.
const peakMiB = () => process.resourceUsage().maxRSS / 1024;

describe('hex of a large input', () => {
  it('is written without holding a string for every byte', async () => {
    const operation = getOperation('hex-encode');
    if (!operation) throw new Error('no hex-encode');
    const input = new Uint8Array(16 * 1024 * 1024).fill(0xab);
    const before = peakMiB();
    const plain = await runOperation(operation, input, defaultParams(operation));
    const spaced = await runOperation(operation, input.subarray(0, 4 * 1024 * 1024), {
      ...defaultParams(operation),
      separator: 'space',
      case: 'upper',
    });
    const shown = viewBytes(input.subarray(0, 8 * 1024 * 1024), 'hex');
    // 32 MiB of output, 12 MiB and a 16 MiB string: a string per byte took over a gigabyte.
    expect(peakMiB() - before).toBeLessThan(400);
    expect(plain.length).toBe(32 * 1024 * 1024);
    expect(new TextDecoder().decode(plain.subarray(0, 6))).toBe('ababab');
    expect(new TextDecoder().decode(plain.subarray(-4))).toBe('abab');
    expect(spaced.length).toBe(12 * 1024 * 1024 - 1);
    expect(new TextDecoder().decode(spaced.subarray(0, 9))).toBe('AB AB AB ');
    expect(spaced.at(-1)).toBe(0x42);
    expect(shown.text.length).toBe(16 * 1024 * 1024);
    expect(shown.text.startsWith('abab')).toBe(true);
  }, 60_000);
});
