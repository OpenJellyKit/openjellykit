import { describe, expect, it } from 'vitest';
import type { RandomBelow } from '@/engines/random-draw';
import {
  firstName,
  generateName,
  isUnfortunate,
  lastName,
  syllables,
  username,
  type NameOptions,
} from './logic';
import { s } from './strings';

const zero: RandomBelow = () => 0;
const top: RandomBelow = (n) => n - 1;

const base: NameOptions = { kind: 'full', length: 'medium', separator: 'none', digits: true };

describe('known sources', () => {
  it('builds the first and last pieces of every table', () => {
    expect(firstName('medium', zero)).toBe('Aba');
    expect(firstName('medium', top)).toBe('Zyzyck');
    expect(lastName('medium', zero)).toBe('Aba');
    expect(lastName('medium', top)).toBe('Zyckholt');
  });

  it('pads a name that would be a lone vowel', () => {
    expect(syllables(1, zero)).toBe('aba');
    expect(firstName('short', zero)).toBe('Aba');
  });

  it('builds usernames with initials, separators and digits', () => {
    expect(username({ ...base, kind: 'username' }, zero)).toBe('aaba10');
    expect(username({ ...base, kind: 'username', digits: false, separator: 'dot' }, zero)).toBe(
      'a.aba',
    );
    expect(username({ ...base, kind: 'username', separator: 'underscore' }, top)).toBe(
      'zyzyck_zyckholt9999',
    );
  });

  it('joins full names', () => {
    expect(generateName(base, zero)).toBe(s.fullName('Aba', 'Aba'));
  });
});

describe('random output', () => {
  const many = (options: NameOptions, n = 2000) =>
    Array.from({ length: n }, () => generateName(options));

  it('gives capitalised, letters-only names of the requested length', () => {
    for (const length of ['short', 'medium', 'long'] as const) {
      for (const name of many({ ...base, kind: 'first', length })) {
        expect(name).toMatch(/^[A-Z][a-z]{2,}$/);
        expect(name.length).toBeLessThanOrEqual(length === 'long' ? 4 * 4 + 2 : 2 * 4 + 2);
      }
    }
    for (const name of many({ ...base, kind: 'last', length: 'long' })) {
      expect(name).toMatch(/^[A-Z][a-z]{2,}$/);
    }
  });

  it('makes full names of two words', () => {
    for (const name of many(base, 500)) expect(name).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+$/);
  });

  it('makes usernames safe for sign-up forms', () => {
    for (const name of many({ ...base, kind: 'username', separator: 'dot' }, 1000)) {
      expect(name).toMatch(/^[a-z]+\.[a-z]+\d{2,4}$/);
    }
    for (const name of many({ ...base, kind: 'username', digits: false }, 500)) {
      expect(name).toMatch(/^[a-z]+$/);
    }
  });

  it('rarely repeats itself', () => {
    expect(new Set(many(base, 5000)).size).toBeGreaterThan(4900);
    expect(new Set(many({ ...base, kind: 'first' }, 2000)).size).toBeGreaterThan(1500);
  });
});

describe('unfortunate words', () => {
  it('draws again rather than print a swear word', () => {
    // f + u + ck spells a swear word; the second draw spells "Ban".
    const script = [0, 8, 7, 12, 0, 2, 0, 3];
    let i = 0;
    const scripted: RandomBelow = (n) => (script[i++] ?? 0) % n;
    expect(generateName({ ...base, kind: 'first', length: 'short' }, scripted)).toBe('Ban');
  });

  it('checks a username across its joined parts', () => {
    // Initial "f" of the first name, then a surname starting "uck".
    expect(isUnfortunate('f_uckson12')).toBe(true);
    expect(isUnfortunate('brendix.ashford')).toBe(false);
  });
});
