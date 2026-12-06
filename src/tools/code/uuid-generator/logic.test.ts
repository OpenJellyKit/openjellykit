import { describe, expect, it } from 'vitest';
import {
  createUuidV7Generator,
  formatUuid,
  generateUuid,
  timestampOfV7,
  uuidV4,
  uuidV7,
} from './logic';

const SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe('uuidV4', () => {
  it('has the right shape, version and variant', () => {
    for (let round = 0; round < 200; round += 1) {
      const uuid = uuidV4();
      expect(uuid).toMatch(SHAPE);
      expect(uuid[14]).toBe('4');
      expect('89ab').toContain(uuid[19]);
    }
  });

  it('is deterministic for given random bytes and does not mutate them', () => {
    const random = new Uint8Array(16).fill(0xff);
    expect(uuidV4(random)).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff');
    expect(uuidV4(new Uint8Array(16))).toBe('00000000-0000-4000-8000-000000000000');
    expect([...random]).toEqual(new Array(16).fill(0xff));
  });

  it('does not repeat', () => {
    const seen = new Set(Array.from({ length: 2000 }, () => uuidV4()));
    expect(seen.size).toBe(2000);
  });
});

describe('uuidV7', () => {
  it('embeds the timestamp and sets version and variant', () => {
    const at = Date.UTC(2026, 0, 2, 3, 4, 5, 678);
    const uuid = uuidV7(at, new Uint8Array(10));
    expect(uuid).toMatch(SHAPE);
    expect(uuid[14]).toBe('7');
    expect(uuid[19]).toBe('8');
    expect(timestampOfV7(uuid)).toBe(at);
  });

  it('matches the RFC 9562 example timestamp', () => {
    // 2022-02-22T19:22:22.000Z is 0x017F22E279B0 in the RFC's test vector.
    expect(uuidV7(Date.UTC(2022, 1, 22, 19, 22, 22), new Uint8Array(10)).slice(0, 13)).toBe(
      '017f22e2-79b0',
    );
  });

  it('sorts by creation time', () => {
    const earlier = uuidV7(1_700_000_000_000);
    const later = uuidV7(1_700_000_000_001);
    expect(earlier < later).toBe(true);
  });
});

describe('createUuidV7Generator', () => {
  const AT = 1_700_000_000_000;
  const zeros = () => new Uint8Array(10);

  function expectIncreasing(ids: string[]) {
    for (let index = 1; index < ids.length; index += 1) {
      expect((ids[index - 1] ?? '') < (ids[index] ?? ''), `id ${index}`).toBe(true);
    }
  }

  it('counts upwards within one millisecond', () => {
    const next = createUuidV7Generator(() => AT, zeros);
    expect([next(), next(), next()]).toEqual([
      '018bcfe5-6800-7000-8000-000000000000',
      '018bcfe5-6800-7001-8000-000000000000',
      '018bcfe5-6800-7002-8000-000000000000',
    ]);
  });

  it('starts the counter at random, below half its range, and keeps the other bits random', () => {
    const ones = () => new Uint8Array(10).fill(0xff);
    const next = createUuidV7Generator(() => AT, ones);
    expect(next()).toBe('018bcfe5-6800-77ff-bfff-ffffffffffff');
    expect(next()).toBe('018bcfe5-6800-7800-bfff-ffffffffffff');
  });

  it('moves to the next millisecond when the counter is used up', () => {
    const next = createUuidV7Generator(() => AT, zeros);
    const ids = Array.from({ length: 4098 }, next);
    expect(ids[4095]).toBe('018bcfe5-6800-7fff-8000-000000000000');
    expect(ids[4096]).toBe('018bcfe5-6801-7000-8000-000000000000');
    expect(ids[4097]).toBe('018bcfe5-6801-7001-8000-000000000000');
    expectIncreasing(ids);
  });

  it('starts a new count when the clock moves on', () => {
    let now = AT;
    const next = createUuidV7Generator(() => now, zeros);
    next();
    next();
    now = AT + 1;
    expect(next()).toBe('018bcfe5-6801-7000-8000-000000000000');
  });

  it('keeps counting, rather than going backwards, if the clock steps back', () => {
    const clock = [AT, AT - 5000, AT - 5000, AT + 1];
    let call = 0;
    const next = createUuidV7Generator(() => clock[call++] ?? AT + 1);
    const ids = [next(), next(), next(), next()];
    expectIncreasing(ids);
    expect(ids.map(timestampOfV7)).toEqual([AT, AT, AT, AT + 1]);
  });

  it('keeps ids in creation order however many are made in one millisecond', () => {
    const next = createUuidV7Generator(() => AT);
    const ids = Array.from({ length: 10_000 }, next);
    expectIncreasing(ids);
    for (const uuid of ids) {
      expect(uuid).toMatch(SHAPE);
      expect(uuid[14]).toBe('7');
      expect('89ab').toContain(uuid[19]);
    }
    expect(timestampOfV7(ids[0] ?? '')).toBe(AT);
    expect(new Set(ids.map((uuid) => uuid.slice(19))).size).toBe(10_000);
  });

  it('does not change the random bytes it is given', () => {
    const bytes = new Uint8Array(10).fill(0xff);
    createUuidV7Generator(
      () => AT,
      () => bytes,
    )();
    expect([...bytes]).toEqual(new Array(10).fill(0xff));
  });
});

describe('formatting', () => {
  const base = '0123abcd-4567-4890-abcd-ef0123456789';

  it('applies case, hyphens and braces independently', () => {
    expect(formatUuid(base, { uppercase: true, hyphens: true, braces: false })).toBe(
      base.toUpperCase(),
    );
    expect(formatUuid(base, { uppercase: false, hyphens: false, braces: false })).toBe(
      '0123abcd45674890abcdef0123456789',
    );
    expect(formatUuid(base, { uppercase: true, hyphens: true, braces: true })).toBe(
      `{${base.toUpperCase()}}`,
    );
  });

  it('generates the requested version', () => {
    const options = { uppercase: false, hyphens: true, braces: false };
    expect(generateUuid({ ...options, version: 'v4' })[14]).toBe('4');
    expect(generateUuid({ ...options, version: 'v7' })[14]).toBe('7');
  });

  it('generates a full batch of v7 ids in creation order', () => {
    const options = { version: 'v7', uppercase: false, hyphens: true, braces: false } as const;
    for (let round = 0; round < 20; round += 1) {
      const batch = Array.from({ length: 500 }, () => generateUuid(options));
      for (let index = 1; index < batch.length; index += 1) {
        expect((batch[index - 1] ?? '') < (batch[index] ?? ''), `id ${index}`).toBe(true);
      }
    }
  });

  it('stamps generated v7 ids with the current time', () => {
    const before = Date.now();
    const stamp = timestampOfV7(
      generateUuid({ version: 'v7', uppercase: false, hyphens: true, braces: false }),
    );
    // The stamp may run a few milliseconds ahead if earlier ids used up a counter.
    expect(stamp).toBeGreaterThanOrEqual(before);
    expect(stamp).toBeLessThan(before + 1000);
  });
});
