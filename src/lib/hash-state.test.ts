import { describe, expect, it } from 'vitest';
import { isStateHash, readHashParams } from './hash-state';

describe('isStateHash', () => {
  it('recognises the format shared links already use', () => {
    expect(isStateHash('#amount=123000&years=10')).toBe(true);
    expect(isStateHash('amount=123000')).toBe(true);
    expect(isStateHash('#text=')).toBe(true);
    expect(isStateHash('#text=a%3Db')).toBe(true);
  });

  it('treats an empty fragment as state at its starting values', () => {
    expect(isStateHash('')).toBe(true);
    expect(isStateHash('#')).toBe(true);
  });

  it('treats a plain anchor as an anchor', () => {
    expect(isStateHash('#main')).toBe(false);
    expect(isStateHash('#faq')).toBe(false);
    expect(isStateHash('#amount')).toBe(false);
  });
});

describe('readHashParams', () => {
  it('reads key and value pairs', () => {
    expect(Object.fromEntries(readHashParams('#amount=123000&years=10'))).toEqual({
      amount: '123000',
      years: '10',
    });
  });
});
