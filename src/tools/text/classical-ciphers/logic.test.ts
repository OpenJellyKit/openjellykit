import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  affine,
  atbash,
  bruteForce,
  caesar,
  inverse26,
  railFence,
  rankShifts,
  transform,
  vigenere,
} from './logic';
import type { Options } from './options';

const base: Options = {
  cipher: 'caesar',
  direction: 'encode',
  shift: 3,
  bruteForce: false,
  key: 'LEMON',
  a: '5',
  b: 8,
  rails: 3,
};
const PANGRAM = 'THE QUICK BROWN FOX JUMPS OVER THE LAZY DOG';
const PROSE =
  'It was a bright cold day in April, and the clocks were striking thirteen. Winston Smith, his chin nuzzled into his breast in an effort to escape the vile wind, slipped quickly through the glass doors.';

describe('Caesar', () => {
  it('matches known answers', () => {
    expect(caesar(PANGRAM, 3)).toBe('WKH TXLFN EURZQ IRA MXPSV RYHU WKH ODCB GRJ');
    expect(caesar('Hello, World!', 13)).toBe('Uryyb, Jbeyq!');
    expect(caesar('xyz', 3)).toBe('abc');
  });

  it('wraps shifts outside 0 to 25 and decodes', () => {
    expect(caesar('abc', 29)).toBe(caesar('abc', 3));
    expect(caesar('abc', -1)).toBe('zab');
    expect(transform('Khoor', { ...base, direction: 'decode' }).output).toBe('Hello');
    expect(transform('Hello', { ...base, shift: 0 }).output).toBe('Hello');
  });

  it('leaves everything but A to Z alone and says so', () => {
    const result = transform('Café 123 😀 Ωmega', base);
    expect(result.output).toBe('Fdié 123 😀 Ωphjd');
    expect(result.notice?.text).toBe(
      'Only the letters A to Z are changed; accented letters, digits, spaces and punctuation are kept as they are.',
    );
    expect(transform('abc', base).notice).toBeUndefined();
    expect(transform('', base).output).toBe('');
  });
});

describe('Caesar brute force', () => {
  it('ranks the shift that was used first', () => {
    for (const shift of [1, 7, 13, 25]) {
      expect(rankShifts(caesar(PROSE, shift)).shifts[0]).toBe(shift);
    }
  });

  it('lists all 25 shifts with a decoded preview', () => {
    const result = bruteForce(
      caesar('Attack at dawn, the enemy is weak at the river crossing', 10),
    );
    const lines = result.output.split('\n');
    expect(lines).toHaveLength(25);
    expect(lines[0]).toBe('Shift 10: Attack at dawn, the enemy is weak at the river crossing');
    expect(result.notice).toEqual({
      tone: 'info',
      text: 'The likeliest shift is 10. Set Shift to it and turn off Try every shift to decode the whole text.',
    });
    const options: Options = { ...base, direction: 'decode', bruteForce: true };
    expect(transform('Khoor', options).output.split('\n')).toHaveLength(25);
  });

  it('lists the shifts in order when there are no letters', () => {
    const result = bruteForce('123 !!!');
    expect(result.output.split('\n')[0]).toBe('Shift 1: 123 !!!');
    expect(result.notice?.tone).toBe('warn');
  });

  it('keeps previews short on long input', () => {
    const result = bruteForce(PROSE.repeat(5000));
    const first = result.output.split('\n')[0] ?? '';
    expect(first.endsWith('…')).toBe(true);
    expect(first.length).toBeLessThan(220);
  });
});

describe('Vigenère', () => {
  it('matches known answers', () => {
    expect(vigenere('ATTACKATDAWN', 'LEMON', false)).toBe('LXFOPVEFRNHR');
    expect(vigenere('LXFOPVEFRNHR', 'LEMON', true)).toBe('ATTACKATDAWN');
    expect(vigenere('attack at dawn!', 'lemon', false)).toBe('lxfopv ef rnhr!');
  });

  it('ignores non-letters in the key and in the text', () => {
    expect(vigenere('ATTACKATDAWN', 'le-mon 1', false)).toBe('LXFOPVEFRNHR');
    expect(vigenere('A T', 'AB', false)).toBe('A U');
  });

  it('round-trips', () => {
    const encoded = transform(PROSE, { ...base, cipher: 'vigenere', key: 'Orwell' }).output;
    expect(
      transform(encoded, { ...base, cipher: 'vigenere', key: 'Orwell', direction: 'decode' })
        .output,
    ).toBe(PROSE);
  });

  it('needs a key with letters', () => {
    expect(() => vigenere('abc', '123', false)).toThrow(ToolError);
    expect(() => vigenere('abc', '', false)).toThrow(
      'The keyword needs at least one letter from A to Z.',
    );
  });
});

describe('Atbash', () => {
  it('matches known answers and is its own inverse', () => {
    expect(atbash('ABCXYZ')).toBe('ZYXCBA');
    expect(atbash('Hello, World')).toBe('Svool, Dliow');
    expect(atbash(atbash(PROSE))).toBe(PROSE);
    expect(transform('wizard', { ...base, cipher: 'atbash', direction: 'decode' }).output).toBe(
      'draziw',
    );
  });
});

describe('Affine', () => {
  it('matches known answers', () => {
    expect(affine('AFFINE CIPHER', 5, 8, false)).toBe('IHHWVC SWFRCP');
    expect(affine('IHHWVC SWFRCP', 5, 8, true)).toBe('AFFINE CIPHER');
    // a = 25, b = 25 is Atbash.
    expect(affine('Hello', 25, 25, false)).toBe(atbash('Hello'));
    // a = 1 is Caesar.
    expect(affine('Hello', 1, 3, false)).toBe(caesar('Hello', 3));
  });

  it('round-trips every usable multiplier', () => {
    for (const a of [1, 3, 5, 7, 9, 11, 15, 17, 19, 21, 23, 25]) {
      expect(inverse26(a)).not.toBeNull();
      expect(affine(affine(PROSE, a, 17, false), a, 17, true)).toBe(PROSE);
    }
  });

  it('refuses a multiplier with no inverse', () => {
    expect(inverse26(13)).toBeNull();
    expect(inverse26(2)).toBeNull();
    expect(() => affine('abc', 13, 0, false)).toThrow(
      'That multiplier shares a factor with 26, so different letters would encode the same way. Choose an odd multiplier other than 13.',
    );
  });
});

describe('Rail fence', () => {
  it('matches known answers', () => {
    expect(railFence('WEAREDISCOVEREDFLEEATONCE', 3, false)).toBe('WECRLTEERDSOEEFEAOCAIVDEN');
    expect(railFence('WECRLTEERDSOEEFEAOCAIVDEN', 3, true)).toBe('WEAREDISCOVEREDFLEEATONCE');
    expect(railFence('HELLOWORLD', 2, false)).toBe('HLOOLELWRD');
  });

  it('leaves text no longer than the rails alone', () => {
    expect(railFence('abc', 3, false)).toBe('abc');
    expect(railFence('', 3, false)).toBe('');
    expect(railFence('a', 2, true)).toBe('a');
  });

  it('keeps emoji whole and round-trips any rail count', () => {
    const text = 'Zoë 👍🏽 met 東京 at 9:30!\nNext line.';
    for (let rails = 2; rails <= 50; rails += 1) {
      expect(railFence(railFence(text, rails, false), rails, true)).toBe(text);
    }
    expect(
      transform(railFence(text, 4, false), {
        ...base,
        cipher: 'railfence',
        rails: 4,
        direction: 'decode',
      }).output,
    ).toBe(text);
  });

  it('treats a typed fractional rail count or offset as a whole number', () => {
    const text = 'WEAREDISCOVEREDFLEEATONCE';
    const rails = { ...base, cipher: 'railfence', rails: 3.5 } as const;
    expect(transform(text, rails).output).toBe('WECRLTEERDSOEEFEAOCAIVDEN');
    expect(transform('WECRLTEERDSOEEFEAOCAIVDEN', { ...rails, direction: 'decode' }).output).toBe(
      text,
    );
    const affineOptions = { ...base, cipher: 'affine', a: '5', b: 8.5 } as const;
    expect(transform('affine cipher', affineOptions).output).toBe('ihhwvc swfrcp');
    expect(transform('ihhwvc swfrcp', { ...affineOptions, direction: 'decode' }).output).toBe(
      'affine cipher',
    );
  });

  it('copes with very large input', () => {
    const big = PROSE.repeat(4000);
    const start = performance.now();
    expect(railFence(railFence(big, 7, false), 7, true)).toBe(big);
    expect(vigenere(vigenere(big, 'KEY', false), 'KEY', true)).toBe(big);
    expect(performance.now() - start).toBeLessThan(5000);
  });
});
