import * as nodeCrypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { bytesToHex } from '@/engines/secure-random';
import { computeArgon2, hashPassword, verifyPassword } from './compute';
import {
  constantTimeEqual,
  encodeHash,
  hashReadout,
  memorySize,
  paramsFromOptions,
  parseEncoded,
  saltFromOptions,
  verifyReadout,
  type Argon2Params,
  type Variant,
} from './logic';
import type { Options } from './options';

const utf8 = (text: string) => new TextEncoder().encode(text);

const params = (
  variant: Variant,
  iterations: number,
  memory: number,
  parallelism: number,
  salt = 'somesalt',
  hashLength = 32,
): Argon2Params => ({ variant, iterations, memory, parallelism, salt: utf8(salt), hashLength });

/*
 * Known answers published with the Argon2 reference implementation (its test
 * suite, version 1.3), for the password "password" and salt "somesalt" unless
 * stated. They were checked independently against Node's own Argon2.
 */
const REFERENCE: [Variant, string, string, number, number, number, string][] = [
  [
    'argon2i',
    'password',
    'somesalt',
    2,
    65536,
    1,
    'c1628832147d9720c5bd1cfd61367078729f6dfb6f8fea9ff98158e0d7816ed0',
  ],
  [
    'argon2i',
    'password',
    'somesalt',
    2,
    256,
    1,
    '89e9029f4637b295beb027056a7336c414fadd43f6b208645281cb214a56452f',
  ],
  [
    'argon2i',
    'password',
    'somesalt',
    2,
    256,
    2,
    '4ff5ce2769a1d7f4c8a491df09d41a9fbe90e5eb02155a13e4c01e20cd4eab61',
  ],
  [
    'argon2i',
    'password',
    'somesalt',
    1,
    65536,
    1,
    'd168075c4d985e13ebeae560cf8b94c3b5d8a16c51916b6f4ac2da3ac11bbecf',
  ],
  [
    'argon2i',
    'password',
    'somesalt',
    4,
    65536,
    1,
    'aaa953d58af3706ce3df1aefd4a64a84e31d7f54175231f1285259f88174ce5b',
  ],
  [
    'argon2i',
    'differentpassword',
    'somesalt',
    2,
    65536,
    1,
    '14ae8da01afea8700c2358dcef7c5358d9021282bd88663a4562f59fb74d22ee',
  ],
  [
    'argon2i',
    'password',
    'diffsalt',
    2,
    65536,
    1,
    'b0357cccfbef91f3860b0dba447b2348cbefecadaf990abfe9cc40726c521271',
  ],
  [
    'argon2id',
    'password',
    'somesalt',
    2,
    65536,
    1,
    '09316115d5cf24ed5a15a31a3ba326e5cf32edc24702987c02b6566f61913cf7',
  ],
  [
    'argon2id',
    'password',
    'somesalt',
    2,
    256,
    1,
    '9dfeb910e80bad0311fee20f9c0e2b12c17987b4cac90c2ef54d5b3021c68bfe',
  ],
  [
    'argon2id',
    'password',
    'somesalt',
    2,
    256,
    2,
    '6d093c501fd5999645e0ea3bf620d7b8be7fd2db59c20d9fff9539da2bf57037',
  ],
  [
    'argon2id',
    'password',
    'somesalt',
    1,
    65536,
    1,
    'f6a5adc1ba723dddef9b5ac1d464e180fcd9dffc9d1cbf76cca2fed795d9ca98',
  ],
  [
    'argon2id',
    'password',
    'somesalt',
    4,
    65536,
    1,
    '9025d48e68ef7395cca9079da4c4ec3affb3c8911fe4f86d1a2520856f63172c',
  ],
  [
    'argon2id',
    'differentpassword',
    'somesalt',
    2,
    65536,
    1,
    '0b84d652cf6b0c4beaef0dfe278ba6a80df6696281d7e0d2891b817d8c458fde',
  ],
  [
    'argon2id',
    'password',
    'diffsalt',
    2,
    65536,
    1,
    'bdf32b05ccc42eb15d58fd19b1f856b113da1e9a5874fdcc544308565aa8141c',
  ],
];

/** Encoded forms published alongside the same reference vectors. */
const REFERENCE_ENCODED = {
  i: '$argon2i$v=19$m=65536,t=2,p=1$c29tZXNhbHQ$wWKIMhR9lyDFvRz9YTZweHKfbftvj+qf+YFY4NeBbtA',
  iSmall: '$argon2i$v=19$m=256,t=2,p=1$c29tZXNhbHQ$iekCn0Y3spW+sCcFanM2xBT63UP2sghkUoHLIUpWRS8',
  iTwoLanes: '$argon2i$v=19$m=256,t=2,p=2$c29tZXNhbHQ$T/XOJ2mh1/TIpJHfCdQan76Q5esCFVoT5MAeIM1Oq2E',
  id: '$argon2id$v=19$m=65536,t=2,p=1$c29tZXNhbHQ$CTFhFdXPJO1aFaMaO6Mm5c8y7cJHAph8ArZWb2GRPPc',
};

/** Node's own Argon2 (OpenSSL), a second implementation to compare with. */
const nodeArgon2 = (nodeCrypto as { argon2Sync?: unknown }).argon2Sync as
  | ((
      algorithm: string,
      options: {
        message: string | Uint8Array;
        nonce: Uint8Array;
        parallelism: number;
        tagLength: number;
        memory: number;
        passes: number;
      },
    ) => Buffer)
  | undefined;

function independent(password: string, p: Argon2Params): string {
  if (!nodeArgon2) throw new Error('Node has no Argon2');
  return nodeArgon2(p.variant, {
    message: password,
    nonce: p.salt,
    parallelism: p.parallelism,
    tagLength: p.hashLength,
    memory: p.memory,
    passes: p.iterations,
  }).toString('hex');
}

const baseOptions: Options = {
  mode: 'hash',
  variant: 'argon2id',
  memory: 65536,
  iterations: 3,
  parallelism: 4,
  hashLength: 32,
  salt: 'random',
  saltValue: '',
  encoded: '',
};

describe('reference vectors', () => {
  it.each(REFERENCE)('%s %s/%s t=%i m=%i p=%i', async (variant, password, salt, t, m, p, hex) => {
    const result = await hashPassword(password, params(variant, t, m, p, salt));
    expect(bytesToHex(result.hash)).toBe(hex);
  });

  it('writes the published encoded forms', async () => {
    expect((await hashPassword('password', params('argon2i', 2, 65536, 1))).encoded).toBe(
      REFERENCE_ENCODED.i,
    );
    expect((await hashPassword('password', params('argon2i', 2, 256, 1))).encoded).toBe(
      REFERENCE_ENCODED.iSmall,
    );
    expect((await hashPassword('password', params('argon2i', 2, 256, 2))).encoded).toBe(
      REFERENCE_ENCODED.iTwoLanes,
    );
    expect((await hashPassword('password', params('argon2id', 2, 65536, 1))).encoded).toBe(
      REFERENCE_ENCODED.id,
    );
  });
});

describe.runIf(nodeArgon2)('agrees with a second implementation', () => {
  it.each<[string, Argon2Params]>([
    ['argon2d', params('argon2d', 3, 1024, 4)],
    ['argon2d with a long tag', params('argon2d', 1, 64, 1, 'saltsalt', 128)],
    ['argon2id at the defaults', params('argon2id', 3, 65536, 4, '0123456789abcdef')],
    ['argon2i with a 4-byte tag', params('argon2i', 1, 32, 4, 'saltsalt', 4)],
    ['argon2id with 16 lanes', params('argon2id', 1, 128, 16, 'saltsalt', 64)],
  ])('%s', async (_, p) => {
    expect(bytesToHex(await computeArgon2('password', p))).toBe(independent('password', p));
  });

  it('hashes Unicode passwords as UTF-8', async () => {
    const p = params('argon2id', 2, 256, 1, 'sälzchen-🧂');
    for (const password of ['pässwörd', 'пароль', '密码🔑', 'é', ' ']) {
      expect(bytesToHex(await computeArgon2(password, p))).toBe(independent(password, p));
    }
  });
});

describe('verify', () => {
  it('accepts every published encoded hash for its password', async () => {
    for (const encoded of Object.values(REFERENCE_ENCODED)) {
      expect(await verifyPassword('password', encoded)).toBe(true);
      expect(await verifyPassword('Password', encoded)).toBe(false);
    }
  });

  it('round-trips a fresh hash, with surrounding whitespace ignored', async () => {
    const result = await hashPassword(
      'correct horse',
      paramsFromOptions({ ...baseOptions, memory: 1024 }),
    );
    expect(await verifyPassword('correct horse', `  ${result.encoded}\n`)).toBe(true);
    expect(await verifyPassword('correct horse ', result.encoded)).toBe(false);
    await expect(verifyPassword('', result.encoded)).rejects.toThrow(
      'Type the password to hash or check.',
    );
  });

  it('is not fooled by a truncated hash part', async () => {
    const encoded = REFERENCE_ENCODED.id;
    // 40 characters still decode to 30 bytes: a valid but shorter tag, which must not match.
    const truncated = encoded.slice(0, -3);
    expect(parseEncoded(truncated).hash).toHaveLength(30);
    expect(await verifyPassword('password', truncated)).toBe(false);
    // Down to a 6-byte tag.
    const parts = encoded.split('$');
    const short = [...parts.slice(0, -1), parts.at(-1)?.slice(0, 8)].join('$');
    expect(await verifyPassword('password', short)).toBe(false);
  });

  it('is not fooled by an altered hash, salt or parameter', async () => {
    const encoded = REFERENCE_ENCODED.id;
    expect(await verifyPassword('password', encoded.replace('CTFh', 'CTFi'))).toBe(false);
    expect(await verifyPassword('password', encoded.replace('c29tZXNhbHQ', 'c29tZXNhbHU'))).toBe(
      false,
    );
    expect(await verifyPassword('password', encoded.replace('t=2', 't=3'))).toBe(false);
    expect(await verifyPassword('password', encoded.replace('argon2id', 'argon2i'))).toBe(false);
  });

  it('refuses a malformed or truncated encoded string before any work', () => {
    const encoded = REFERENCE_ENCODED.id;
    expect(() => parseEncoded('')).toThrow('Paste the encoded Argon2 hash');
    expect(() => parseEncoded('   ')).toThrow('Paste the encoded Argon2 hash');
    expect(() => parseEncoded('password')).toThrow('That is not an encoded Argon2 hash.');
    expect(() => parseEncoded('$2b$10$abcdefghijklmnopqrstuv')).toThrow('not an encoded Argon2');
    expect(() => parseEncoded(encoded.split('$').slice(0, -1).join('$'))).toThrow(
      'not an encoded Argon2',
    );
    expect(() => parseEncoded(`${encoded}$`)).toThrow('not an encoded Argon2');
    expect(() => parseEncoded(encoded.replace('argon2id', 'argon2x'))).toThrow(
      'not an encoded Argon2',
    );
    expect(() => parseEncoded(encoded.replace(',p=1', ''))).toThrow('not an encoded Argon2');
    expect(() => parseEncoded(encoded.replace('p=1', 'p=1,keyid=abc'))).toThrow(
      'not an encoded Argon2',
    );
    expect(() => parseEncoded(encoded.slice(0, -1) + '=')).toThrow('hash in this hash string');
    expect(() => parseEncoded(`${encoded}=`)).toThrow('not valid Base64');
    expect(() => parseEncoded(encoded.replace('c29tZXNhbHQ', 'c29tZXNhbHQ='))).toThrow(
      'The salt in this hash is not valid Base64',
    );
    // A non-canonical spelling of the same bytes (unused low bits set).
    expect(() => parseEncoded(encoded.replace('c29tZXNhbHQ', 'c29tZXNhbHU'))).not.toThrow();
    expect(() => parseEncoded(encoded.replace('c29tZXNhbHQ', 'c29tZXNhbHR'))).toThrow(
      'The salt in this hash is not valid Base64',
    );
    expect(() => parseEncoded(encoded.replace('CTFh', 'CT-h'))).toThrow('not valid Base64');
    expect(() => parseEncoded(encoded.replace(/\$[^$]+$/, '$CTFhF'))).toThrow('not valid Base64');
    expect(() => parseEncoded(encoded.replace(/\$[^$]+$/, '$CTFh'))).toThrow('shorter than the 4');
    expect(() => parseEncoded(encoded.replace('c29tZXNhbHQ', 'c29tZQ'))).toThrow(
      'at least 8 bytes long; this one is 4 bytes',
    );
  });

  it('refuses other versions with a message that says which', () => {
    const encoded = REFERENCE_ENCODED.id;
    expect(() => parseEncoded(encoded.replace('v=19$', ''))).toThrow('version 1.0');
    expect(() => parseEncoded(encoded.replace('v=19', 'v=16'))).toThrow('This hash says v=16.');
    expect(() => parseEncoded(encoded.replace('v=19', 'v=019'))).toThrow('says v=019');
  });

  it('refuses parameters that are invalid or beyond this page', () => {
    const encoded = REFERENCE_ENCODED.id;
    expect(() => parseEncoded(encoded.replace('m=65536', 'm=065536'))).toThrow(
      'The m= value in this hash is not a valid number.',
    );
    expect(() => parseEncoded(encoded.replace('m=65536', 'm=99999999999'))).toThrow('m= value');
    expect(() => parseEncoded(encoded.replace('m=65536', 'm=-1'))).toThrow('m= value');
    expect(() => parseEncoded(encoded.replace('t=2', 't=0'))).toThrow('Iterations must be');
    expect(() => parseEncoded(encoded.replace('t=2', 't=21'))).toThrow('from 1 to 20');
    expect(() => parseEncoded(encoded.replace('p=1', 'p=0'))).toThrow('Parallelism must be');
    expect(() => parseEncoded(encoded.replace('m=65536', 'm=7'))).toThrow(
      'at least 8 KiB for each lane: 8 KiB',
    );
    expect(() => parseEncoded(encoded.replace('m=65536,t=2,p=1', 'm=16,t=2,p=4'))).toThrow(
      '32 KiB with this parallelism',
    );
    expect(() => parseEncoded(encoded.replace('m=65536', 'm=2097152'))).toThrow(
      'This needs 2,097,152 KiB of memory, more than the 262,144 KiB (256 MiB) this page will use.',
    );
    const long = '$argon2id$v=19$m=64,t=1,p=1$c29tZXNhbHQ$' + 'A'.repeat(176);
    expect(() => parseEncoded(long)).toThrow('longer than 128 bytes');
  });

  it('copes with hostile input quickly', () => {
    const started = Date.now();
    expect(() => parseEncoded('$argon2id$'.repeat(20_000))).toThrow('not an encoded Argon2');
    expect(() => parseEncoded(`$argon2id$v=19$m=${'1'.repeat(50_000)},t=1,p=1$a$b`)).toThrow();
    expect(() => parseEncoded('$argon2id$v=19$m=64,t=1,p=1$\u0000\u0000$AAAA')).toThrow(
      'salt in this hash',
    );
    expect(Date.now() - started).toBeLessThan(1000);
  });
});

describe('options', () => {
  it('draws a 16-byte random salt from the given source', () => {
    const counts: number[] = [];
    const salt = saltFromOptions({ salt: 'random', saltValue: 'ignored' }, (count) => {
      counts.push(count);
      return new Uint8Array(count).fill(7);
    });
    expect(counts).toEqual([16]);
    expect(salt).toEqual(new Uint8Array(16).fill(7));
  });

  it('uses the real secure random source by default', () => {
    const a = saltFromOptions({ salt: 'random', saltValue: '' });
    const b = saltFromOptions({ salt: 'random', saltValue: '' });
    expect(a).toHaveLength(16);
    expect(bytesToHex(a)).not.toBe(bytesToHex(b));
  });

  it('reads a text salt as UTF-8 and a hex salt as bytes', () => {
    expect(saltFromOptions({ salt: 'text', saltValue: 'somesalt' })).toEqual(utf8('somesalt'));
    expect(saltFromOptions({ salt: 'text', saltValue: 'sels🧂' })).toHaveLength(8);
    expect(saltFromOptions({ salt: 'hex', saltValue: ' 0102030405060708 ' })).toEqual(
      new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]),
    );
    expect(saltFromOptions({ salt: 'hex', saltValue: 'DEADBEEF deadbeef' })).toHaveLength(8);
  });

  it('refuses salts Argon2 does not allow', () => {
    expect(() => saltFromOptions({ salt: 'text', saltValue: '' })).toThrow(
      'Enter a salt, or choose Random.',
    );
    expect(() => saltFromOptions({ salt: 'hex', saltValue: '   ' })).toThrow('Enter a salt');
    expect(() => saltFromOptions({ salt: 'text', saltValue: 'short' })).toThrow(
      'A salt must be at least 8 bytes long; this one is 5 bytes.',
    );
    expect(() => saltFromOptions({ salt: 'hex', saltValue: '01020304050607' })).toThrow(
      'this one is 7 bytes',
    );
    expect(() => saltFromOptions({ salt: 'hex', saltValue: '0102030405060708g' })).toThrow(
      'The salt must be hexadecimal',
    );
    expect(() => saltFromOptions({ salt: 'hex', saltValue: '010203040506070' })).toThrow(
      'The salt must be hexadecimal',
    );
    expect(() => saltFromOptions({ salt: 'text', saltValue: 'x'.repeat(513) })).toThrow(
      'at most 512 bytes',
    );
  });

  it('checks every numeric option at its boundaries', () => {
    const fixed = (overrides: Partial<Options>) =>
      paramsFromOptions({ ...baseOptions, ...overrides }, (count) => new Uint8Array(count));
    expect(fixed({}).memory).toBe(65536);
    expect(
      fixed({ memory: 262144, iterations: 20, parallelism: 16, hashLength: 128 }),
    ).toBeTruthy();
    expect(fixed({ memory: 8, parallelism: 1, hashLength: 4 })).toBeTruthy();
    expect(() => fixed({ memory: 262145 })).toThrow('more than the 262,144 KiB');
    expect(() => fixed({ memory: 31, parallelism: 4 })).toThrow('32 KiB with this parallelism');
    expect(() => fixed({ memory: 1024.5 })).toThrow('at least 8 KiB');
    expect(() => fixed({ iterations: 0 })).toThrow(
      'Iterations must be a whole number from 1 to 20.',
    );
    expect(() => fixed({ iterations: 21 })).toThrow('from 1 to 20');
    expect(() => fixed({ iterations: 2.5 })).toThrow('from 1 to 20');
    expect(() => fixed({ parallelism: 17 })).toThrow(
      'Parallelism must be a whole number from 1 to 16.',
    );
    expect(() => fixed({ hashLength: 3 })).toThrow('from 4 to 128');
    expect(() => fixed({ hashLength: 129 })).toThrow('from 4 to 128');
    expect(() => fixed({ memory: Number.NaN })).toThrow('at least 8 KiB');
  });

  it('checks parameters again where the hash is computed', async () => {
    await expect(computeArgon2('x', params('argon2id', 1, 64, 1, 'short'))).rejects.toThrow(
      'at least 8 bytes',
    );
  });
});

describe('encoding and readouts', () => {
  it('writes Base64 without padding', () => {
    const p = params('argon2d', 1, 64, 2, 'saltsalt9');
    expect(encodeHash(p, new Uint8Array([1, 2, 3, 4, 5]))).toBe(
      '$argon2d$v=19$m=64,t=1,p=2$c2FsdHNhbHQ5$AQIDBAU',
    );
  });

  it('compares in full', () => {
    expect(constantTimeEqual(new Uint8Array([1, 2]), new Uint8Array([1, 2]))).toBe(true);
    expect(constantTimeEqual(new Uint8Array([1, 2]), new Uint8Array([1, 3]))).toBe(false);
    expect(constantTimeEqual(new Uint8Array([1, 2]), new Uint8Array([1, 2, 0]))).toBe(false);
    expect(constantTimeEqual(new Uint8Array(), new Uint8Array())).toBe(true);
  });

  it('states memory in MiB and KiB', () => {
    expect(memorySize(65536)).toBe('64 MiB');
    expect(memorySize(19456)).toBe('19 MiB');
    expect(memorySize(1536)).toBe('1.5 MiB');
    expect(memorySize(64)).toBe('64 KiB');
  });

  it('summarises a hash and says where the salt came from', async () => {
    const result = await hashPassword('password', params('argon2id', 2, 256, 2));
    const random = hashReadout(result, true);
    expect(random.summary?.text).toBe('Hashed with Argon2id using 256 KiB, 2 passes and 2 lanes.');
    const rows = random.sections[0];
    expect(rows?.kind === 'rows' && rows.rows.map((row) => row.value)).toEqual([
      result.encoded,
      '6d093c501fd5999645e0ea3bf620d7b8be7fd2db59c20d9fff9539da2bf57037',
    ]);
    expect(JSON.stringify(random)).toContain('A new random 16-byte salt');
    expect(JSON.stringify(random)).toContain('Lanes are computed one after another');
    const own = hashReadout({ ...result, parallelism: 1 }, false);
    expect(JSON.stringify(own)).toContain('the salt you supplied');
    expect(JSON.stringify(own)).not.toContain('Lanes are computed');
  });

  it('reports a match and a mismatch in words, with the parameters read', () => {
    const parsed = parseEncoded(REFERENCE_ENCODED.i);
    expect(verifyReadout(parsed, true).summary).toEqual({
      tone: 'ok',
      text: 'The password matches this hash.',
    });
    const mismatch = verifyReadout(parsed, false);
    expect(mismatch.summary?.text).toBe('The password does not match this hash.');
    const [rows] = mismatch.sections;
    expect(rows?.kind === 'rows' && rows.rows.map((row) => row.value).slice(0, 7)).toEqual([
      'Argon2i',
      '19 (Argon2 1.3)',
      '65,536 KiB (64 MiB)',
      '2',
      '1 lane',
      '32 bytes',
      'c29tZXNhbHQ',
    ]);
  });
});

describe('hostile and boundary input', () => {
  const encoded = REFERENCE_ENCODED.id;
  const unpadded = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64').replace(/=+$/, '');

  it('refuses whitespace, case changes and odd characters inside an encoded hash', () => {
    for (const bad of [
      encoded.replace('m=65536,t=2', 'm=65536, t=2'),
      encoded.replace('$CTFh', '$ CTFh'),
      encoded.replace('CTFh', 'CT\nFh'),
      encoded.replace('$argon2id', '$Argon2id'),
      encoded.replace('$argon2id', '$argon2ID'),
      encoded.replace('t=2', 't=+2'),
      encoded.replace('t=2', 't=2.0'),
      encoded.replace('t=2', 't=0x2'),
      encoded.replace('t=2', 't=２'),
      encoded.replace('m=65536,t=2,p=1', 't=2,m=65536,p=1'),
      encoded.replace('m=65536,t=2,p=1', 'm=65536,p=1,t=2'),
      encoded.replace('v=19', 'v=19,v=19'),
      encoded.replace('c29tZXNhbHQ', 'c29tZXNh‮bHQ'),
      encoded.replace('c29tZXNhbHQ', 'c29tZXNh-_HQ'),
      encoded.split('$v=19').join('$$v=19'),
      `x${encoded}`,
      encoded.slice(1),
    ]) {
      expect(() => parseEncoded(bad), bad).toThrow();
    }
  });

  it('refuses costs that would exhaust memory before any work, however they are written', async () => {
    const started = Date.now();
    for (const [from, to] of [
      ['m=65536', 'm=4294967295'],
      ['m=65536', 'm=262145'],
      ['t=2', 't=4294967295'],
      ['p=1', 'p=16777215'],
      ['m=65536', 'm=9999999999'],
    ] as const) {
      await expect(verifyPassword('password', encoded.replace(from, to))).rejects.toThrow();
    }
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it('accepts the declared maximums in an encoded hash and nothing above them', () => {
    const salt512 = unpadded(new Uint8Array(512).fill(1));
    const hash128 = unpadded(new Uint8Array(128).fill(2));
    const at = `$argon2id$v=19$m=262144,t=20,p=16$${salt512}$${hash128}`;
    const parsed = parseEncoded(at);
    expect([parsed.memory, parsed.iterations, parsed.parallelism, parsed.salt.length]).toEqual([
      262144, 20, 16, 512,
    ]);
    expect(parsed.hashLength).toBe(128);
    const salt513 = unpadded(new Uint8Array(513).fill(1));
    expect(() => parseEncoded(at.replace(salt512, salt513))).toThrow('at most 512 bytes');
    expect(() => parseEncoded(at.replace('p=16', 'p=17'))).toThrow('from 1 to 16');
    expect(() => parseEncoded(at.replace('t=20', 't=21'))).toThrow('from 1 to 20');
    expect(() => parseEncoded(at.replace('m=262144', 'm=262145'))).toThrow('more than the');
  });

  it.runIf(nodeArgon2)('hashes awkward passwords exactly as given', async () => {
    const p = params('argon2id', 1, 64, 1);
    for (const password of ['a\u0000b', '‮gnp', ' padded ', 'x'.repeat(4096), 'é']) {
      expect(bytesToHex(await computeArgon2(password, p))).toBe(independent(password, p));
    }
    // Composed and decomposed é are different passwords: nothing is normalised.
    expect(bytesToHex(await computeArgon2('é', p))).not.toBe(
      bytesToHex(await computeArgon2('é', p)),
    );
  });

  it('answers a wrong password with false, never with an error', async () => {
    for (const wrong of ['passwore', 'Password', 'password ', 'p', 'x'.repeat(4096)]) {
      await expect(verifyPassword(wrong, encoded)).resolves.toBe(false);
    }
  });
});
