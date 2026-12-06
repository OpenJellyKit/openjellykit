import { describe, expect, it } from 'vitest';
import {
  hashPassword,
  hashReadout,
  MAX_COST,
  parseHash,
  verifyPassword,
  verifyReadout,
} from './logic';
import { s } from './strings';

// Published OpenBSD bcrypt test vectors (password, salt, expected hash).
const VECTORS: [string, string, string][] = [
  [
    '',
    '$2a$06$DCq7YPn5Rq63x1Lad4cll.',
    '$2a$06$DCq7YPn5Rq63x1Lad4cll.TV4S6ytwfsfvkgY8jIucDrjc8deX1s.',
  ],
  [
    'U*U',
    '$2a$05$CCCCCCCCCCCCCCCCCCCCC.',
    '$2a$05$CCCCCCCCCCCCCCCCCCCCC.E5YPO9kmyuRGyh0XouQYb4YMJKvyOeW',
  ],
  // Made with Apache htpasswd, a separate implementation.
  [
    'abc',
    '$2y$04$9.KsKSYAmHDJ0gYAfXELju',
    '$2y$04$9.KsKSYAmHDJ0gYAfXELjuBGDRDQE4v.wVQT7I9SPPlOt/ETx0TI.',
  ],
];

describe('hashPassword', () => {
  it.each(VECTORS)('matches the published vector for %j', async (password, salt, expected) => {
    expect(await hashPassword(password, 4, salt)).toBe(expected);
  });

  it('makes a fresh salt each time, at the chosen cost', async () => {
    const first = await hashPassword('secret', 4);
    const second = await hashPassword('secret', 4);
    expect(first).not.toBe(second);
    expect(parseHash(first).cost).toBe(4);
    expect(await verifyPassword('secret', first)).toBe(true);
    expect(await verifyPassword('secret', second)).toBe(true);
  });

  it('refuses a cost outside the offered range', async () => {
    await expect(hashPassword('x', 3)).rejects.toThrow(s.chooseACost(4, MAX_COST));
    await expect(hashPassword('x', MAX_COST + 1)).rejects.toThrow(s.chooseACost(4, MAX_COST));
    await expect(hashPassword('x', 5.5)).rejects.toThrow(s.chooseACost(4, MAX_COST));
  });
});

describe('verifyPassword', () => {
  it('checks hashes made by another implementation (Apache htpasswd, $2y$)', async () => {
    const unicode = '$2y$05$.YaPtZINV2MXwunuYGDqTOKpjbLO83phVDz5NVAXdEr9ZfzVDnjk.';
    expect(await verifyPassword('pässwörd 🔑', unicode)).toBe(true);
    expect(await verifyPassword('passwörd 🔑', unicode)).toBe(false);
    const plain = '$2y$04$9.KsKSYAmHDJ0gYAfXELjuBGDRDQE4v.wVQT7I9SPPlOt/ETx0TI.';
    expect(await verifyPassword('abc', plain)).toBe(true);
    expect(await verifyPassword('abd', plain)).toBe(false);
  });

  it('accepts surrounding whitespace in the pasted hash', async () => {
    const [, , hash] = VECTORS[1]!;
    expect(await verifyPassword('U*U', `  ${hash}\n`)).toBe(true);
  });

  it('ignores everything after 72 bytes, as bcrypt does', async () => {
    const long = 'a'.repeat(72);
    const hash = await hashPassword(long, 4);
    expect(await verifyPassword(`${long}anything`, hash)).toBe(true);
    expect(await verifyPassword(long.slice(1), hash)).toBe(false);
  });
});

describe('parseHash', () => {
  it('splits a hash into version, cost, salt and digest', () => {
    expect(parseHash(VECTORS[0]![2])).toEqual({
      hash: VECTORS[0]![2],
      version: '2a',
      cost: 6,
      salt: 'DCq7YPn5Rq63x1Lad4cll.',
      digest: 'TV4S6ytwfsfvkgY8jIucDrjc8deX1s.',
    });
  });

  it('explains every way a hash can be refused', () => {
    expect(() => parseHash('  ')).toThrow(s.enterAHash);
    expect(() => parseHash('5f4dcc3b5aa765d61d8327deb882cf99')).toThrow(s.notABcryptHash);
    expect(() => parseHash(`${VECTORS[0]![2]}x`)).toThrow(s.notABcryptHash);
    expect(() => parseHash(VECTORS[0]![2].replace('$2a$', '$2x$'))).toThrow(
      s.unsupportedVersion('2x'),
    );
    expect(() => parseHash(VECTORS[0]![2].replace('$06$', '$03$'))).toThrow(s.costOutOfRange(3));
    expect(() => parseHash(VECTORS[0]![2].replace('$06$', '$40$'))).toThrow(s.costOutOfRange(40));
    expect(() => parseHash(VECTORS[0]![2].replace('$06$', '$20$'))).toThrow(s.costTooHigh(20, 16));
  });

  it('stays fast on a long hostile string', () => {
    const started = Date.now();
    expect(() => parseHash(`$2a$10$${'.'.repeat(200_000)}`)).toThrow(s.notABcryptHash);
    expect(Date.now() - started).toBeLessThan(500);
  });
});

describe('readouts', () => {
  it('shows the hash and its parts, and warns about long passwords', () => {
    const readout = hashReadout('x'.repeat(80), VECTORS[0]![2]);
    expect(readout.summary).toEqual({ tone: 'ok', text: s.hashedAtCost(6) });
    expect(JSON.stringify(readout)).toContain(s.truncated(80));
    expect(JSON.stringify(hashReadout('short', VECTORS[0]![2]))).not.toContain('72');
  });

  it('counts bytes, not characters, toward the 72-byte limit', () => {
    // 25 emoji are 25 characters but 100 bytes.
    expect(JSON.stringify(hashReadout('😀'.repeat(25), VECTORS[0]![2]))).toContain(
      s.truncated(100),
    );
  });

  it('reports a match and a mismatch in words', () => {
    expect(verifyReadout('a', VECTORS[0]![2], true).summary).toEqual({
      tone: 'ok',
      text: s.matches,
    });
    expect(verifyReadout('a', VECTORS[0]![2], false).summary).toEqual({
      tone: 'danger',
      text: s.doesNotMatch,
    });
  });
});
