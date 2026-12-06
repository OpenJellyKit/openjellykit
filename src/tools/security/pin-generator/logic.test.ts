import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { describeSpace, generatePin, weakness } from './logic';
import meta from './meta';

const base = { length: 6, avoidWeak: true, unique: false };

/** A random source that replays the given digits, then repeats the last one. */
function replay(...values: number[]) {
  let index = 0;
  return (max: number) => {
    const value = values[Math.min(index, values.length - 1)] ?? 0;
    index += 1;
    return value % max;
  };
}

describe('weakness', () => {
  it('flags runs up and down, including across 9 and 0', () => {
    for (const pin of ['1234', '0123', '6543', '3210', '7890', '8901', '123456', '987654']) {
      expect(weakness(pin)).toBe('sequence');
    }
  });

  it('flags a shorter block repeated', () => {
    for (const pin of ['1111', '0000', '1212', '2020', '123123', '121212', '00000000']) {
      expect(weakness(pin)).toBe('repeatedBlock');
    }
  });

  it('flags three identical digits in a row', () => {
    for (const pin of ['5550', '1000', '19997', '4777']) expect(weakness(pin)).toBe('tripleRun');
  });

  it('passes ordinary PINs', () => {
    for (const pin of ['2580', '1357', '4071', '1122', '1243', '738291', '1221']) {
      expect(weakness(pin)).toBeNull();
    }
  });
});

describe('generatePin', () => {
  it('has exactly the requested number of digits at both ends of the range', () => {
    expect(generatePin({ ...base, length: 4 })).toMatch(/^\d{4}$/);
    expect(generatePin({ ...base, length: 20 })).toMatch(/^\d{20}$/);
  });

  it('keeps leading zeros', () => {
    expect(generatePin({ ...base, avoidWeak: false, length: 4 }, replay(0, 0, 7, 3))).toBe('0073');
  });

  it('redraws a weak PIN instead of patching it', () => {
    // First draw 1234 (sequence), second 1111 (repeat), third 2580.
    const random = replay(1, 2, 3, 4, 1, 1, 1, 1, 2, 5, 8, 0);
    expect(generatePin({ ...base, length: 4 }, random)).toBe('2580');
  });

  it('returns a weak PIN when the check is off', () => {
    expect(generatePin({ ...base, length: 4, avoidWeak: false }, replay(1, 2, 3, 4))).toBe('1234');
  });

  it('never returns a weak PIN with the check on', () => {
    for (let index = 0; index < 3000; index += 1) {
      expect(weakness(generatePin({ ...base, length: 4 }))).toBeNull();
    }
  });

  it('uses each digit once when asked, up to all ten', () => {
    for (let index = 0; index < 200; index += 1) {
      const pin = generatePin({ ...base, length: 10, unique: true });
      expect([...pin].sort().join('')).toBe('0123456789');
    }
    expect(generatePin({ ...base, unique: true, avoidWeak: false }, replay(0))).toBe('012345');
  });

  it('is roughly uniform over digits', () => {
    const counts = new Array<number>(10).fill(0);
    for (let index = 0; index < 5000; index += 1) {
      for (const digit of generatePin({ ...base, length: 8, avoidWeak: false })) {
        counts[Number(digit)] = (counts[Number(digit)] ?? 0) + 1;
      }
    }
    for (const count of counts) expect(Math.abs(count - 4000)).toBeLessThan(400);
  });

  it('refuses lengths outside the range', () => {
    for (const length of [3, 21, 4.5, Number.NaN]) {
      expect(() => generatePin({ ...base, length })).toThrow(ToolError);
    }
    expect(() => generatePin({ ...base, length: 3 })).toThrow(
      'Choose a length from 4 to 20 digits.',
    );
  });

  it('refuses a unique-digit PIN longer than ten', () => {
    expect(() => generatePin({ ...base, length: 11, unique: true })).toThrow(
      'There are only 10 digits, so a PIN that uses each digit once can be at most 10 long.',
    );
  });

  it('stops on a broken random source rather than looping forever', () => {
    expect(() => generatePin({ ...base, length: 4 }, () => 0)).toThrow(/kept producing/);
  });
});

describe('describeSpace', () => {
  it('counts every code when nothing is filtered', () => {
    expect(describeSpace({ length: 4, avoidWeak: false, unique: false })).toBe(
      'Drawn evenly from 10,000 possible codes (about 13.3 bits of entropy).',
    );
    expect(describeSpace({ length: 4, avoidWeak: false, unique: true })).toBe(
      'Drawn evenly from 5,040 possible codes (about 12.3 bits of entropy).',
    );
  });

  it('says the filtered space is a little smaller', () => {
    expect(describeSpace({ length: 6, avoidWeak: true, unique: false })).toBe(
      'Drawn evenly from the codes that pass your checks: a little under 19.9 bits of entropy.',
    );
  });
});

describe('how much the weak-PIN check removes', () => {
  function weakShare(length: number, samples: number): number {
    // A fixed linear congruential sequence keeps the estimate repeatable.
    let state = 12345;
    let weak = 0;
    for (let sample = 0; sample < samples; sample += 1) {
      let pin = '';
      for (let index = 0; index < length; index += 1) {
        state = (state * 1103515245 + 12345) % 2 ** 31;
        pin += String(Math.floor((state / 2 ** 31) * 10));
      }
      if (weakness(pin) !== null) weak += 1;
    }
    return weak / samples;
  }

  // 20 runs up or down (with wrap), 10 of one digit, 90 alternating pairs,
  // 180 with three of a kind at one end: 300 in all.
  it('removes 300 of the 10,000 four-digit codes', () => {
    let weak = 0;
    for (let code = 0; code < 10_000; code += 1) {
      if (weakness(String(code).padStart(4, '0')) !== null) weak += 1;
    }
    expect(weak).toBe(300);
  });

  it('removes about 15% of 20-digit codes, as the FAQ says', () => {
    const share = weakShare(20, 50_000);
    expect(share).toBeGreaterThan(0.14);
    expect(share).toBeLessThan(0.17);
    const answer = meta.faq.find((item) => item.q.includes('easier to guess'))?.a ?? '';
    expect(answer).toContain('about 15 percent');
    expect(answer).not.toContain('well under a tenth of a bit');
  });
});
