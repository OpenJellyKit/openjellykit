import { createCipheriv, createHash, createHmac, pbkdf2Sync } from 'node:crypto';
import {
  deflateRawSync,
  deflateSync,
  gunzipSync,
  gzipSync,
  inflateRawSync,
  unzipSync,
} from 'node:zlib';
import { blake2b } from '@noble/hashes/blake2.js';
import { describe, expect, it } from 'vitest';
import { base64ToBytes, bytesToBase64 } from '@/engines/base64';
import { decryptBytes, encryptBytes } from '@/engines/password-encryption';
import { ToolError } from '@/lib/errors';
import { decompress } from './compression';
import {
  CATEGORIES,
  MAX_RECIPE_JSON_CHARS,
  MAX_STEP_OUTPUT_BYTES,
  MAX_STEPS,
  OPERATIONS,
  OPERATION_RUNNERS,
  createStep,
  defaultParams,
  getOperation,
  hasSecrets,
  isUtf8,
  messages as s,
  paramApplies,
  parseRecipe,
  randomParamHex,
  recipeToJson,
  resultExtension,
  runOperation,
  runRecipe,
  viewBytes,
  withoutSecrets,
  type ParamValues,
  type RecipeStep,
} from './index';

const enc = (text: string) => new TextEncoder().encode(text);
const dec = (bytes: Uint8Array) => new TextDecoder().decode(bytes);
const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString('hex');
const fromHex = (text: string) => new Uint8Array(Buffer.from(text, 'hex'));

async function op(id: string, input: Uint8Array, params: ParamValues = {}): Promise<Uint8Array> {
  const operation = getOperation(id);
  if (!operation) throw new Error(`no operation ${id}`);
  return runOperation(operation, input, { ...defaultParams(operation), ...params });
}

async function failure(id: string, input: Uint8Array, params: ParamValues = {}): Promise<string> {
  try {
    await op(id, input, params);
  } catch (error) {
    if (error instanceof ToolError) return error.message;
    throw error;
  }
  throw new Error(`${id} did not fail`);
}

const step = (opId: string, params: ParamValues = {}, enabled = true): RecipeStep => ({
  ...createStep(opId),
  params: { ...createStep(opId).params, ...params },
  enabled,
});

describe('the registry', () => {
  it('has unique ids, known categories and complete parameters', () => {
    const ids = OPERATIONS.map((operation) => operation.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(Object.keys(OPERATION_RUNNERS).sort()).toEqual([...ids].sort());
    const categories = new Set(CATEGORIES.map((category) => category.id));
    for (const operation of OPERATIONS) {
      expect(categories.has(operation.category)).toBe(true);
      expect(operation.label.length).toBeGreaterThan(1);
      expect(operation.summary.length).toBeGreaterThan(10);
      for (const param of operation.params) {
        if (param.kind === 'choice') {
          expect(param.options.map((option) => option.value)).toContain(param.default);
        }
        if (param.kind === 'integer') {
          expect(param.default).toBeGreaterThanOrEqual(param.min);
          expect(param.default).toBeLessThanOrEqual(param.max);
        }
      }
    }
  });

  it('covers the first set of operations', () => {
    for (const id of [
      'base64-encode',
      'base64-decode',
      'hex-encode',
      'hex-decode',
      'url-encode',
      'url-decode',
      'md5',
      'sha-1',
      'sha-256',
      'sha-384',
      'sha-512',
      'sha3-256',
      'blake2b',
      'blake3',
      'crc32',
      'hmac',
      'pbkdf2-sha256',
      'aes-gcm-encrypt',
      'aes-gcm-decrypt',
      'aes-cbc-encrypt',
      'aes-cbc-decrypt',
      'aes-ctr-encrypt',
      'aes-ctr-decrypt',
      'gzip-compress',
      'gzip-decompress',
      'zlib-compress',
      'zlib-decompress',
      'deflate-compress',
      'deflate-decompress',
    ]) {
      expect(getOperation(id), id).toBeDefined();
    }
    expect(getOperation('rot13')).toBeUndefined();
  });

  it('offers random hex of the right length from the secure generator', () => {
    const gcm = getOperation('aes-gcm-encrypt');
    if (!gcm) throw new Error('missing');
    const values = defaultParams(gcm);
    expect(randomParamHex(gcm, 'key', values)).toMatch(/^[0-9a-f]{64}$/);
    expect(randomParamHex(gcm, 'key', { ...values, key: '00'.repeat(16) })).toMatch(
      /^[0-9a-f]{32}$/,
    );
    expect(randomParamHex(gcm, 'nonce', values)).toMatch(/^[0-9a-f]{24}$/);
    expect(randomParamHex(gcm, 'aad', values)).toBeNull();
    expect(randomParamHex(gcm, 'nope', values)).toBeNull();
    const first = randomParamHex(gcm, 'key', values);
    expect(randomParamHex(gcm, 'key', values)).not.toBe(first);
    const hmac = getOperation('hmac');
    if (!hmac) throw new Error('missing');
    expect(randomParamHex(hmac, 'key', { ...defaultParams(hmac), hash: 'sha-512' })).toHaveLength(
      128,
    );
  });

  it('shows the PBKDF2 password field only when the password is typed', () => {
    const pbkdf2 = getOperation('pbkdf2-sha256');
    const password = pbkdf2?.params.find((param) => param.name === 'password');
    if (!password) throw new Error('missing');
    expect(paramApplies(password, { passwordFrom: 'input' })).toBe(false);
    expect(paramApplies(password, { passwordFrom: 'field' })).toBe(true);
  });
});

describe('encoding', () => {
  it('writes Base64 as RFC 4648 does', async () => {
    const vectors: [string, string][] = [
      ['', ''],
      ['f', 'Zg=='],
      ['fo', 'Zm8='],
      ['foo', 'Zm9v'],
      ['foob', 'Zm9vYg=='],
      ['fooba', 'Zm9vYmE='],
      ['foobar', 'Zm9vYmFy'],
    ];
    for (const [plain, encoded] of vectors) {
      expect(dec(await op('base64-encode', enc(plain)))).toBe(encoded);
      expect(dec(await op('base64-decode', enc(encoded)))).toBe(plain);
    }
  });

  it('uses the URL-safe alphabet without padding when asked, and reads both', async () => {
    const bytes = Uint8Array.of(0xfb, 0xff);
    expect(dec(await op('base64-encode', bytes))).toBe('+/8=');
    expect(dec(await op('base64-encode', bytes, { alphabet: 'url' }))).toBe('-_8');
    expect(await op('base64-decode', enc('-_8'))).toEqual(bytes);
    expect(await op('base64-decode', enc('+/8=\n'))).toEqual(bytes);
  });

  it('refuses invalid Base64 with a message naming the step', async () => {
    const message = await failure('base64-decode', enc('ab$d'));
    expect(message).toContain(s.opBase64Decode);
    expect(message).toContain('not valid Base64');
    expect(await failure('base64-decode', enc('abcde'))).toContain('off by one');
    expect(await failure('base64-decode', Uint8Array.of(0xff, 0x41))).toContain('alphabet');
  });

  it('writes and reads hex in every form', async () => {
    expect(dec(await op('hex-encode', enc('Hi!')))).toBe('486921');
    expect(dec(await op('hex-encode', Uint8Array.of(0xde, 0xad), { case: 'upper' }))).toBe('DEAD');
    expect(dec(await op('hex-encode', Uint8Array.of(1, 2, 255), { separator: 'colon' }))).toBe(
      '01:02:ff',
    );
    expect(dec(await op('hex-encode', Uint8Array.of(1, 2), { separator: 'space' }))).toBe('01 02');
    expect(dec(await op('hex-encode', new Uint8Array(0)))).toBe('');
    expect(await op('hex-decode', enc('48 69\n21'))).toEqual(enc('Hi!'));
    expect(await op('hex-decode', enc('0x48, 0x69'))).toEqual(enc('Hi'));
    expect(await op('hex-decode', enc('de:ad:BE:EF'))).toEqual(
      Uint8Array.of(0xde, 0xad, 0xbe, 0xef),
    );
    expect(await op('hex-decode', enc(''))).toEqual(new Uint8Array(0));
  });

  it('refuses text that is not hex', async () => {
    expect(await failure('hex-decode', enc('zz'))).toContain(s.opHexDecode);
    expect(await failure('hex-decode', enc('abc'))).toContain('odd number');
  });

  it('percent-encodes everything but the RFC 3986 unreserved characters', async () => {
    expect(dec(await op('url-encode', enc('a b&c=é~-._/')))).toBe('a%20b%26c%3D%C3%A9~-._%2F');
    expect(dec(await op('url-encode', enc('a b'), { spaces: 'plus' }))).toBe('a+b');
    expect(dec(await op('url-encode', enc('😀')))).toBe('%F0%9F%98%80');
    // A second implementation: the platform's own encoder, for the characters it also escapes.
    const sample = 'Grüße, 世界 & more?';
    expect(dec(await op('url-encode', enc(sample)))).toBe(encodeURIComponent(sample));
  });

  it('percent-decodes, with plus signs as the person chooses', async () => {
    expect(dec(await op('url-decode', enc('a%20b%26c%3d%C3%A9')))).toBe('a b&c=é');
    expect(dec(await op('url-decode', enc('a+b')))).toBe('a+b');
    expect(dec(await op('url-decode', enc('a+b'), { plus: 'space' }))).toBe('a b');
    expect(dec(await op('url-decode', enc('%F0%9F%98%80')))).toBe('😀');
    expect(await failure('url-decode', enc('50%'))).toContain('byte 3');
    expect(await failure('url-decode', enc('%G1'))).toContain('two hex digits');
    expect(await failure('url-decode', enc('%4'))).toContain(s.opUrlDecode);
  });

  it('round-trips any bytes through every encoding', async () => {
    const bytes = new Uint8Array(1000);
    for (let index = 0; index < bytes.length; index += 1) bytes[index] = (index * 37 + 11) & 255;
    for (const [encode, decode, params] of [
      ['base64-encode', 'base64-decode', {}],
      ['base64-encode', 'base64-decode', { alphabet: 'url' }],
      ['hex-encode', 'hex-decode', { separator: 'space', case: 'upper' }],
      ['url-encode', 'url-decode', {}],
    ] as const) {
      expect(await op(decode, await op(encode, bytes, params))).toEqual(bytes);
    }
  });
});

describe('hashes', () => {
  const abc = enc('abc');
  it('match published digests of "abc"', async () => {
    expect(hex(await op('md5', abc))).toBe('900150983cd24fb0d6963f7d28e17f72');
    expect(hex(await op('sha-1', abc))).toBe('a9993e364706816aba3e25717850c26c9cd0d89d');
    expect(hex(await op('sha-256', abc))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(hex(await op('sha-384', abc))).toBe(
      'cb00753f45a35e8bb5a03d699ac65007272c32ab0eded1631a8b605a43ff5bed8086072ba1e7cc2358baeca134c825a7',
    );
    expect(hex(await op('sha-512', abc))).toBe(
      'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f',
    );
    expect(hex(await op('sha3-256', abc))).toBe(
      '3a985da74fe225b2045c172d6bd390bd855f086e3e9d525b46bfe24511431532',
    );
    // RFC 7693, appendix A.
    expect(hex(await op('blake2b', abc))).toBe(
      'ba80a53f981c4d0d6a2797b69f12f6e94c212f14685ac4b74b12bb6fdbffa2d17d87c5392aab792dc252d5de4533cc9518d38aa8dbf1925ab92386edd4009923',
    );
    expect(hex(await op('blake3', abc))).toBe(
      '6437b3ac38465133ffb63b75273a8db548c558465d79db03fd359c6cd5bd9d85',
    );
  });

  it('match published digests of the empty input', async () => {
    const empty = new Uint8Array(0);
    expect(hex(await op('md5', empty))).toBe('d41d8cd98f00b204e9800998ecf8427e');
    expect(hex(await op('sha-256', empty))).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
    expect(hex(await op('blake3', empty))).toBe(
      'af1349b9f5f9a1a6a0404dea36dcc9499bcb25c9adc112b7cc9a93cae41f3262',
    );
    expect(hex(await op('crc32', empty))).toBe('00000000');
  });

  it('gives CRC32 as four bytes, most significant first (check value of "123456789")', async () => {
    expect(hex(await op('crc32', enc('123456789')))).toBe('cbf43926');
  });

  it('agree with a second implementation on Unicode and large inputs', async () => {
    const big = new Uint8Array(5 * 1024 * 1024 + 3);
    for (let index = 0; index < big.length; index += 1) big[index] = index % 251;
    for (const input of [enc('Ünïcødé 世界 😀'), big]) {
      for (const [id, name] of [
        ['md5', 'md5'],
        ['sha-1', 'sha1'],
        ['sha-256', 'sha256'],
        ['sha-384', 'sha384'],
        ['sha-512', 'sha512'],
        ['sha3-256', 'sha3-256'],
        ['blake2b', 'blake2b512'],
      ] as const) {
        expect(hex(await op(id, input)), id).toBe(createHash(name).update(input).digest('hex'));
      }
      expect(hex(await op('blake2b', input, { bits: '256' }))).toBe(
        hex(blake2b(input, { dkLen: 32 })),
      );
      expect(hex(await op('blake2b', input, { bits: '384' }))).toBe(
        hex(blake2b(input, { dkLen: 48 })),
      );
    }
    expect(hex(await op('blake2b', abc, { bits: '256' }))).toBe(
      'bddd813c634239723171ef3fee98579b94964e3bb1cb3e427262c8c068d52319',
    );
  });
});

describe('HMAC', () => {
  it('matches RFC 4231 test cases 1 and 2', async () => {
    const key1 = '0b'.repeat(20);
    expect(hex(await op('hmac', enc('Hi There'), { keyFormat: 'hex', key: key1 }))).toBe(
      'b0344c61d8db38535ca8afceaf0bf12b881dc200c9833da726e9376c2e32cff7',
    );
    const data = enc('what do ya want for nothing?');
    expect(hex(await op('hmac', data, { key: 'Jefe' }))).toBe(
      '5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843',
    );
    expect(hex(await op('hmac', data, { key: 'Jefe', hash: 'sha-512' }))).toBe(
      '164b7a7bfcf819e2e395fbe73b56e0a387bd64222e831fd610270cd7ea2505549758bf75c05a994a6d034f65f8f0e6fdcaeab1a34d4a6b4b636e070a38bce737',
    );
  });

  it('takes a text key as UTF-8, as a second implementation does', async () => {
    const key = 'clé 🔑';
    expect(hex(await op('hmac', enc('message'), { key }))).toBe(
      createHmac('sha256', Buffer.from(key, 'utf8')).update('message').digest('hex'),
    );
  });

  it('refuses an empty key or a key that is not hex', async () => {
    expect(await failure('hmac', enc('x'))).toBe(s.opFailed(s.opHmac, s.paramEmpty(s.nKey)));
    expect(await failure('hmac', enc('x'), { keyFormat: 'hex', key: 'xyz' })).toContain(
      'not valid hexadecimal',
    );
  });
});

describe('PBKDF2-SHA-256', () => {
  it('matches published vectors for "password" and "salt"', async () => {
    const params = { saltFormat: 'text', salt: 'salt', length: 32 };
    expect(hex(await op('pbkdf2-sha256', enc('password'), { ...params, iterations: 1 }))).toBe(
      '120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b',
    );
    expect(hex(await op('pbkdf2-sha256', enc('password'), { ...params, iterations: 4096 }))).toBe(
      'c5e478d59288c841aa530db6845c4c8d962893a001ce4e11a4963873aa98134a',
    );
  });

  it('takes the password from the field and the salt as hex, like a second implementation', async () => {
    const salt = '00112233445566778899aabbccddeeff';
    const derived = await op('pbkdf2-sha256', enc('ignored'), {
      passwordFrom: 'field',
      password: 'pässwörd',
      salt,
      iterations: 1000,
      length: 50,
    });
    expect(hex(derived)).toBe(
      pbkdf2Sync('pässwörd', Buffer.from(salt, 'hex'), 1000, 50, 'sha256').toString('hex'),
    );
  });

  it('refuses an empty password', async () => {
    expect(await failure('pbkdf2-sha256', new Uint8Array(0), { iterations: 1 })).toContain(
      s.pbkdf2NoPassword,
    );
    expect(
      await failure('pbkdf2-sha256', enc('x'), { passwordFrom: 'field', iterations: 1 }),
    ).toContain(s.pbkdf2NoPassword);
  });
});

describe('AES', () => {
  // NIST SP 800-38A, appendix F.
  const key128 = '2b7e151628aed2a6abf7158809cf4f3c';
  const iv = '000102030405060708090a0b0c0d0e0f';
  const p1 = '6bc1bee22e409f96e93d7e117393172a';
  const p2 = 'ae2d8a571e03ac9c9eb76fac45af8e51';

  it('CBC matches NIST SP 800-38A F.2 for 128, 192 and 256-bit keys', async () => {
    const plain = fromHex(p1 + p2);
    expect(hex(await op('aes-cbc-encrypt', plain, { key: key128, iv, padding: 'none' }))).toBe(
      '7649abac8119b246cee98e9b12e9197d5086cb9b507219ee95db113a917678b2',
    );
    const key192 = '8e73b0f7da0e6452c810f32b809079e562f8ead2522c6b7b';
    expect(
      hex(await op('aes-cbc-encrypt', fromHex(p1), { key: key192, iv, padding: 'none' })),
    ).toBe('4f021db243bc633d7178183a9fa071e8');
    const key256 = '603deb1015ca71be2b73aef0857d77811f352c073b6108d72d9810a30914dff4';
    expect(
      hex(await op('aes-cbc-encrypt', fromHex(p1), { key: key256, iv, padding: 'none' })),
    ).toBe('f58c4c04d6e5f1ba779eabfb5f7bfbd6');
    expect(
      hex(
        await op('aes-cbc-decrypt', fromHex('7649abac8119b246cee98e9b12e9197d'), {
          key: key128,
          iv,
          padding: 'none',
        }),
      ),
    ).toBe(p1);
  });

  it('CBC pads with PKCS#7 like a second implementation, and round-trips', async () => {
    const plain = enc('Attack at dawn, 東京 😀');
    const ours = await op('aes-cbc-encrypt', plain, { key: key128, iv });
    const cipher = createCipheriv('aes-128-cbc', fromHex(key128), fromHex(iv));
    expect(hex(ours)).toBe(Buffer.concat([cipher.update(plain), cipher.final()]).toString('hex'));
    expect(await op('aes-cbc-decrypt', ours, { key: key128, iv })).toEqual(plain);
    expect((await op('aes-cbc-encrypt', new Uint8Array(0), { key: key128, iv })).length).toBe(16);
  });

  it('CTR matches NIST SP 800-38A F.5.1 and counts like a second implementation', async () => {
    const counter = 'f0f1f2f3f4f5f6f7f8f9fafbfcfdfeff';
    expect(hex(await op('aes-ctr-encrypt', fromHex(p1 + p2), { key: key128, counter }))).toBe(
      '874d6191b620e3261bef6864990db6ce9806f66b7970fdff8617187bb9fffdff',
    );
    // A counter that wraps past its last value.
    const wrap = 'ff'.repeat(16);
    const plain = new Uint8Array(100).fill(7);
    const cipher = createCipheriv('aes-128-ctr', fromHex(key128), fromHex(wrap));
    expect(hex(await op('aes-ctr-encrypt', plain, { key: key128, counter: wrap }))).toBe(
      Buffer.concat([cipher.update(plain), cipher.final()]).toString('hex'),
    );
    const sealed = await op('aes-ctr-encrypt', plain, { key: key128, counter });
    expect(await op('aes-ctr-decrypt', sealed, { key: key128, counter })).toEqual(plain);
  });

  it('GCM matches the published test cases 1 and 2 (ciphertext, then the 16-byte tag)', async () => {
    const zeroKey = '00'.repeat(16);
    const nonce = '00'.repeat(12);
    expect(hex(await op('aes-gcm-encrypt', new Uint8Array(0), { key: zeroKey, nonce }))).toBe(
      '58e2fccefa7e3061367f1d57a4e7455a',
    );
    expect(hex(await op('aes-gcm-encrypt', new Uint8Array(16), { key: zeroKey, nonce }))).toBe(
      '0388dace60b6a392f328c2b971b2fe78ab6e47d42cec13bdf53a67b21257bddf',
    );
  });

  it('GCM with a 192-bit key and additional data agrees with a second implementation', async () => {
    const key = '000102030405060708090a0b0c0d0e0f1011121314151617';
    const nonce = 'cafebabefacedbaddecaf888';
    const aad = 'feedfacedeadbeef';
    const plain = enc('Ünïcødé payload');
    const ours = await op('aes-gcm-encrypt', plain, { key, nonce, aad });
    const cipher = createCipheriv('aes-192-gcm', fromHex(key), fromHex(nonce));
    cipher.setAAD(fromHex(aad));
    const body = Buffer.concat([cipher.update(plain), cipher.final()]);
    expect(hex(ours)).toBe(body.toString('hex') + cipher.getAuthTag().toString('hex'));
    expect(await op('aes-gcm-decrypt', ours, { key, nonce, aad })).toEqual(plain);
  });

  it('GCM refuses data whose tag does not verify', async () => {
    const key = '11'.repeat(32);
    const nonce = '22'.repeat(12);
    const sealed = await op('aes-gcm-encrypt', enc('secret'), { key, nonce });
    const changed = sealed.slice();
    changed[0] = (changed[0] ?? 0) ^ 1;
    expect(await failure('aes-gcm-decrypt', changed, { key, nonce })).toBe(
      s.opFailed(s.opGcmDecrypt, s.gcmTag),
    );
    expect(await failure('aes-gcm-decrypt', sealed, { key, nonce, aad: '00' })).toContain(s.gcmTag);
    expect(await failure('aes-gcm-decrypt', sealed, { key: '33'.repeat(32), nonce })).toContain(
      s.gcmTag,
    );
    expect(await failure('aes-gcm-decrypt', sealed.subarray(0, 10), { key, nonce })).toContain(
      s.gcmTooShort,
    );
  });

  it('refuses wrong key, IV and nonce lengths, and bad hex', async () => {
    expect(await failure('aes-gcm-encrypt', enc('x'), { nonce: '00'.repeat(12) })).toContain(
      s.paramEmpty(s.nKey),
    );
    expect(
      await failure('aes-gcm-encrypt', enc('x'), { key: '00'.repeat(15), nonce: '00'.repeat(12) }),
    ).toContain(s.aesKeyLength(15));
    expect(
      await failure('aes-gcm-encrypt', enc('x'), { key: '00'.repeat(16), nonce: '00'.repeat(8) }),
    ).toContain(s.nonceLength(8));
    expect(
      await failure('aes-cbc-encrypt', enc('x'), { key: '00'.repeat(16), iv: '00'.repeat(12) }),
    ).toContain(s.ivLength(s.nIv, 12));
    expect(
      await failure('aes-ctr-encrypt', enc('x'), { key: '00'.repeat(16), counter: '' }),
    ).toContain(s.paramEmpty(s.nCounter));
    const badHex = await failure('aes-cbc-encrypt', enc('x'), { key: 'not hex', iv });
    expect(badHex).toContain(s.opCbcEncrypt);
    expect(badHex).toContain('not valid hexadecimal');
  });

  it('CBC refuses bad padding and partial blocks', async () => {
    const sealed = await op('aes-cbc-encrypt', enc('hello'), { key: key128, iv });
    expect(await failure('aes-cbc-decrypt', sealed, { key: '00'.repeat(16), iv })).toContain(
      s.cbcPadding,
    );
    expect(await failure('aes-cbc-decrypt', sealed.subarray(0, 15), { key: key128, iv })).toContain(
      s.cbcBlocks(15),
    );
    expect(await failure('aes-cbc-decrypt', new Uint8Array(0), { key: key128, iv })).toContain(
      s.cbcEmpty,
    );
    expect(
      await failure('aes-cbc-encrypt', enc('hello'), { key: key128, iv, padding: 'none' }),
    ).toContain(s.cbcNoPaddingBlocks(5));
  });
});

describe('password envelope', () => {
  it('round-trips and opens what the password-encryption engine writes', async () => {
    const sealed = await op('envelope-encrypt', enc('a note'), { password: 'correct horse' });
    expect(dec(await op('envelope-decrypt', sealed, { password: 'correct horse' }))).toBe('a note');
    const theirs = await encryptBytes(
      enc('from elsewhere'),
      'pw',
      { kind: 'text' },
      {
        iterations: 1000,
      },
    );
    expect(dec(await op('envelope-decrypt', theirs, { password: 'pw' }))).toBe('from elsewhere');
  });

  it('refuses a wrong password, an empty one and data it did not make', async () => {
    const sealed = await encryptBytes(enc('x'), 'right', { kind: 'text' }, { iterations: 1000 });
    expect(await failure('envelope-decrypt', sealed, { password: 'wrong' })).toContain(
      'password is wrong',
    );
    expect(await failure('envelope-encrypt', enc('x'))).toContain('Enter a password');
    expect(await failure('envelope-decrypt', enc('plain text'), { password: 'x' })).toContain(
      s.opEnvelopeDecrypt,
    );
  });
});

describe('compression', () => {
  const text = enc('the quick brown fox jumps over the lazy dog. '.repeat(500) + 'Ünïcødé 😀');

  it('writes gzip, zlib and raw deflate that a second implementation reads', async () => {
    expect(gunzipSync(await op('gzip-compress', text))).toEqual(Buffer.from(text));
    expect(unzipSync(await op('zlib-compress', text))).toEqual(Buffer.from(text));
    expect(inflateRawSync(await op('deflate-compress', text))).toEqual(Buffer.from(text));
    const fast = await op('gzip-compress', text, { level: 1 });
    const best = await op('gzip-compress', text, { level: 9 });
    expect(best.length).toBeLessThanOrEqual(fast.length);
    expect((await op('gzip-compress', text, { level: 0 })).length).toBeGreaterThan(text.length);
    // No timestamp: the same input always gives the same bytes.
    expect(await op('gzip-compress', text)).toEqual(await op('gzip-compress', text));
  });

  it('reads what a second implementation writes, including empty content', async () => {
    expect(await op('gzip-decompress', gzipSync(text))).toEqual(text);
    expect(await op('zlib-decompress', deflateSync(text))).toEqual(text);
    expect(await op('deflate-decompress', deflateRawSync(text))).toEqual(text);
    expect(await op('gzip-decompress', gzipSync(new Uint8Array(0)))).toEqual(new Uint8Array(0));
  });

  it('reads every member of a multi-member gzip file', async () => {
    const joined = Buffer.concat([gzipSync(enc('first ')), gzipSync(enc('second'))]);
    expect(dec(await op('gzip-decompress', joined))).toBe('first second');
  });

  it('refuses truncated data wherever it is cut', async () => {
    const gz = gzipSync(text);
    for (const cut of [1, 4, 8, 9, 30, gz.length - 12]) {
      const message = await failure('gzip-decompress', gz.subarray(0, gz.length - cut));
      expect(message, `cut ${cut}`).toMatch(/ends too early|damaged/);
    }
    const zl = deflateSync(text);
    for (const cut of [1, 4, 20]) {
      expect(await failure('zlib-decompress', zl.subarray(0, zl.length - cut))).toMatch(
        /ends too early|damaged/,
      );
    }
    const raw = deflateRawSync(text);
    expect(await failure('deflate-decompress', raw.subarray(0, raw.length - 3))).toContain(
      s.truncated,
    );
  });

  it('refuses a checksum that does not match, and extra bytes after the end', async () => {
    const gz = Buffer.from(gzipSync(text));
    const badCrc = Buffer.from(gz);
    badCrc[gz.length - 8] = (badCrc[gz.length - 8] ?? 0) ^ 1;
    expect(await failure('gzip-decompress', badCrc)).toContain(s.gzipChecksum);
    const badSize = Buffer.from(gz);
    badSize[gz.length - 1] = (badSize[gz.length - 1] ?? 0) ^ 1;
    expect(await failure('gzip-decompress', badSize)).toContain(s.gzipChecksum);
    expect(await failure('gzip-decompress', Buffer.concat([gz, Buffer.from([0, 0, 0])]))).toContain(
      s.gzipChecksum,
    );
    const zl = Buffer.from(deflateSync(text));
    zl[zl.length - 1] = (zl[zl.length - 1] ?? 0) ^ 1;
    expect(await failure('zlib-decompress', zl)).toContain(s.zlibChecksum);
  });

  it('refuses data in the wrong format, or none', async () => {
    expect(await failure('gzip-decompress', enc('plain text, not gzip'))).toContain(s.notGzip);
    expect(await failure('zlib-decompress', enc('plain text'))).toContain(s.notZlib);
    expect(await failure('deflate-decompress', Uint8Array.of(0xff, 0xff, 0xff))).toMatch(
      /damaged|ends too early/,
    );
    expect(await failure('gzip-decompress', new Uint8Array(0))).toContain(s.compressedEmpty);
    expect(await failure('zlib-decompress', deflateSync(text).subarray(0, 1))).toContain(s.notZlib);
  });

  it('stops a decompression bomb at the ceiling', async () => {
    const bomb = gzipSync(new Uint8Array(MAX_STEP_OUTPUT_BYTES + 1));
    expect(bomb.length).toBeLessThan(200_000);
    expect(await failure('gzip-decompress', bomb)).toContain('decompresses to more than');
    const small = gzipSync(new Uint8Array(100_000));
    const sums = {
      crc32: async () => new Uint8Array(4),
      adler32: async () => new Uint8Array(4),
    };
    await expect(decompress('gzip', small, 50_000, sums)).rejects.toThrow(
      'decompresses to more than',
    );
    await expect(
      decompress('deflate', deflateRawSync(new Uint8Array(100_000)), 99_999, sums),
    ).rejects.toThrow('decompresses to more than');
  });
});

describe('the recipe JSON', () => {
  const steps = [
    step('gzip-compress', { level: 9 }),
    step('aes-gcm-encrypt', { key: '00'.repeat(32), nonce: '11'.repeat(12) }),
    step('base64-encode', {}, false),
  ];

  it('round-trips, keeping every parameter and the disabled flag', () => {
    const json = recipeToJson(steps);
    const parsed = JSON.parse(json) as { format: string; version: number };
    expect(parsed.format).toBe('byte-recipe');
    expect(parsed.version).toBe(1);
    expect(parseRecipe(json)).toEqual(steps);
  });

  it('fills missing parameters with their defaults', () => {
    const read = parseRecipe('{"format":"byte-recipe","version":1,"steps":[{"op":"hex-encode"}]}');
    expect(read).toEqual([
      { op: 'hex-encode', params: { case: 'lower', separator: 'none' }, enabled: true },
    ]);
  });

  it('refuses everything that is not a recipe, in plain words', () => {
    const wrap = (stepsJson: string) => `{"format":"byte-recipe","version":1,"steps":${stepsJson}}`;
    const cases: [string, string][] = [
      ['not json', s.notJson],
      ['[]', s.notRecipe],
      ['{"steps":{}}', s.notRecipe],
      ['{"format":"other","version":1,"steps":[]}', s.wrongFormat],
      ['{"format":"byte-recipe","version":2,"steps":[]}', s.wrongVersion('2')],
      ['{"format":"byte-recipe","version":1,"steps":[],"extra":1}', s.unknownTopField('extra')],
      [wrap('[1]'), s.stepNotObject(1)],
      [wrap('[{"op":"rot13"}]'), s.unknownOp(1, 'rot13')],
      [wrap('[{"op":"md5","colour":"red"}]'), s.unknownField(1, 'colour')],
      [wrap('[{"op":"md5","enabled":"yes"}]'), s.enabledNotBoolean(1)],
      [wrap('[{"op":"md5","params":[]}]'), s.paramsNotObject(1)],
      [wrap('[{"op":"md5","params":{"bits":1}}]'), s.unknownParam(1, 'bits')],
      [wrap('[{"op":"md5"},{"op":"hmac","params":{"key":5}}]'), s.paramNotString(2, 'key')],
      [
        wrap(`[{"op":"hmac","params":{"key":"${'a'.repeat(5000)}"}}]`),
        s.paramTooLong(1, 'key', 4096),
      ],
      [
        wrap('[{"op":"hex-encode","params":{"case":"title"}}]'),
        s.paramNotChoice(1, 'case', 'lower, upper'),
      ],
      [wrap('[{"op":"gzip-compress","params":{"level":10}}]'), s.paramNotInteger(1, 'level', 0, 9)],
      [
        wrap('[{"op":"gzip-compress","params":{"level":1.5}}]'),
        s.paramNotInteger(1, 'level', 0, 9),
      ],
      [
        wrap('[{"op":"gzip-compress","params":{"level":"6"}}]'),
        s.paramNotInteger(1, 'level', 0, 9),
      ],
      [
        wrap('[{"op":"md5","params":{"__proto__":{"polluted":true}}}]'),
        s.unknownParam(1, '__proto__'),
      ],
      [
        wrap(JSON.stringify(new Array(MAX_STEPS + 1).fill({ op: 'md5' }))),
        s.tooManySteps(MAX_STEPS + 1, MAX_STEPS),
      ],
      [' '.repeat(MAX_RECIPE_JSON_CHARS + 1), s.jsonTooLong('256 KB')],
    ];
    for (const [json, message] of cases) {
      expect(() => parseRecipe(json), json.slice(0, 60)).toThrow(message);
    }
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
  });

  it('accepts the longest recipe allowed', () => {
    const json = recipeToJson(new Array(MAX_STEPS).fill(step('sha-256')));
    expect(parseRecipe(json)).toHaveLength(MAX_STEPS);
  });

  it('knows which recipes hold a key or password, and can drop them', () => {
    expect(hasSecrets(steps)).toBe(true);
    expect(hasSecrets([step('aes-gcm-encrypt', { nonce: '11'.repeat(12) })])).toBe(false);
    expect(hasSecrets([step('hmac', { key: 'k' }, false)])).toBe(true);
    const cleaned = withoutSecrets(steps);
    expect(hasSecrets(cleaned)).toBe(false);
    expect(cleaned[1]?.params.nonce).toBe('11'.repeat(12));
    expect(steps[1]?.params.key).toBe('00'.repeat(32));
  });
});

describe('running a recipe', () => {
  it('runs the steps in order and keeps every output', async () => {
    const run = await runRecipe(enc('abc'), [step('sha-256'), step('hex-encode')]);
    expect(run.failure).toBeNull();
    expect(dec(run.output)).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(run.utf8).toBe(true);
    expect(run.steps.map((result) => result.status)).toEqual(['done', 'done']);
    expect(run.steps[0]?.output?.length).toBe(32);
    expect(run.steps[0]?.utf8).toBe(false);
  });

  it('passes a disabled step through untouched', async () => {
    const run = await runRecipe(enc('hi'), [step('base64-encode', {}, false), step('hex-encode')]);
    expect(dec(run.output)).toBe('6869');
    expect(run.steps[0]?.status).toBe('skipped');
    expect(run.steps[0]?.output).toBeNull();
  });

  it('returns the input for an empty recipe', async () => {
    const run = await runRecipe(enc('same'), []);
    expect(dec(run.output)).toBe('same');
    expect(run.failure).toBeNull();
  });

  it('stops at the first failing step, naming it, and keeps what came before', async () => {
    const run = await runRecipe(enc('hello, recipe runner'), [
      step('base64-encode'),
      step('aes-gcm-decrypt', { key: '00'.repeat(16), nonce: '00'.repeat(12) }),
      step('hex-encode'),
    ]);
    expect(run.failure?.step).toBe(1);
    expect(run.failure?.reason).toBe(s.gcmTag);
    expect(run.failure?.message).toBe(s.stepFailed(2, s.opGcmDecrypt, s.gcmTag));
    expect(run.steps.map((result) => result.status)).toEqual(['done', 'failed', 'not-run']);
    expect(dec(run.output)).toBe('aGVsbG8sIHJlY2lwZSBydW5uZXI=');
  });

  it('reports an unknown operation as a failing step', async () => {
    const run = await runRecipe(enc('x'), [{ op: 'rot13', params: {}, enabled: true }]);
    expect(run.failure?.message).toContain('rot13');
  });

  it('refuses a parameter typed out of range, naming it', async () => {
    const run = await runRecipe(enc('x'), [step('pbkdf2-sha256', { iterations: 0 })]);
    expect(run.failure?.reason).toBe(s.paramRange(s.pIterations, '1', '10,000,000'));
    const long = await runRecipe(enc('x'), [step('hmac', { key: 'k'.repeat(4097) })]);
    expect(long.failure?.reason).toBe(s.paramLength(s.pKey, '4,096'));
    const choice = await runRecipe(enc('x'), [step('hex-encode', { case: 'title' })]);
    expect(choice.failure?.reason).toBe(s.paramChoice(s.pCase));
  });

  it('reports progress before each step and at the end', async () => {
    const seen: number[] = [];
    await runRecipe(enc('x'), [step('md5'), step('sha-1', {}, false), step('hex-encode')], {
      onProgress: ({ step: index, fraction }) => {
        seen.push(index);
        expect(fraction).toBeGreaterThanOrEqual(0);
      },
    });
    expect(seen).toEqual([0, 2, 3]);
  });

  it('stops when its signal aborts', async () => {
    const controller = new AbortController();
    const recipe = [step('sha-256'), step('hex-encode'), step('sha-256')];
    const pending = runRecipe(enc('x'), recipe, {
      signal: controller.signal,
      onProgress: ({ step: index }) => {
        if (index === 1) controller.abort();
      },
    });
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('refuses a step that would grow past the per-step ceiling before running it', async () => {
    const input = new Uint8Array(MAX_STEP_OUTPUT_BYTES / 2 + 1);
    const run = await runRecipe(input, [step('hex-encode')]);
    expect(run.failure?.reason).toBe(s.outputTooLarge('64 MB'));
    expect(run.output).toBe(input);
  });

  it('refuses to hold more than the overall ceiling', async () => {
    const input = new Uint8Array(60 * 1024 * 1024).fill(0x61);
    const run = await runRecipe(input, [
      step('url-decode'),
      step('url-decode'),
      step('url-decode'),
      step('url-decode'),
    ]);
    expect(run.failure?.step).toBe(3);
    expect(run.failure?.reason).toBe(s.retainedTooLarge('256 MB'));
  });

  it('finishes the longest recipe on the largest input', async () => {
    const input = new Uint8Array(16 * 1024 * 1024).fill(1);
    const recipe: RecipeStep[] = [];
    for (let index = 0; index < MAX_STEPS / 2; index += 1) {
      recipe.push(step('sha-256'), step('hex-encode'));
    }
    const started = Date.now();
    const run = await runRecipe(input, recipe);
    expect(run.failure).toBeNull();
    expect(run.output.length).toBe(64);
    expect(Date.now() - started).toBeLessThan(20_000);
  });
});

describe('views', () => {
  it('shows text when the bytes are UTF-8 and hex otherwise', () => {
    expect(viewBytes(enc('héllo'), 'auto')).toEqual({
      form: 'text',
      text: 'héllo',
      truncated: false,
      lossy: false,
    });
    expect(viewBytes(Uint8Array.of(0xff, 0x00), 'auto').form).toBe('hex');
    expect(viewBytes(Uint8Array.of(0xff, 0x00), 'auto').text).toBe('ff00');
    expect(viewBytes(new Uint8Array(0), 'auto').form).toBe('text');
  });

  it('marks a forced text view of other bytes as lossy', () => {
    const view = viewBytes(Uint8Array.of(0x61, 0xff), 'text');
    expect(view.text).toBe('a�');
    expect(view.lossy).toBe(true);
  });

  it('truncates the view, never the data, and never mid-character', () => {
    const bytes = enc('ab😀cd');
    const view = viewBytes(bytes, 'text', { maxBytes: 4 });
    expect(view.text).toBe('ab');
    expect(view.truncated).toBe(true);
    expect(bytes.length).toBe(8);
    const b64 = viewBytes(enc('abcdefgh'), 'base64', { maxBytes: 5 });
    expect(b64.text).toBe('YWJj');
    expect('YWJjZGVmZ2g='.startsWith(b64.text)).toBe(true);
    expect(viewBytes(Uint8Array.of(1, 2, 3), 'hex', { maxBytes: 2 }).text).toBe('0102');
  });

  it('checks UTF-8 across piece boundaries', () => {
    const big = new Uint8Array(1024 * 1024 + 2);
    big.fill(0x61);
    big.set(enc('é'), 1024 * 1024 - 1);
    expect(isUtf8(big)).toBe(true);
    big[big.length - 1] = 0xc3;
    expect(isUtf8(big)).toBe(false);
  });

  it('suggests a file extension from the last step', () => {
    expect(resultExtension([step('gzip-compress')], false)).toBe('gz');
    expect(resultExtension([step('gzip-compress'), step('base64-encode')], true)).toBe('txt');
    expect(resultExtension([step('gzip-compress'), step('md5', {}, false)], false)).toBe('gz');
    expect(resultExtension([step('md5')], false)).toBe('bin');
    expect(resultExtension([], true)).toBe('txt');
  });
});

describe('published vectors, checked independently', () => {
  const million = new Uint8Array(1_000_000).fill(0x61);

  it('MD5 matches the RFC 1321 test suite', async () => {
    const suite: [string, string][] = [
      ['', 'd41d8cd98f00b204e9800998ecf8427e'],
      ['a', '0cc175b9c0f1b6a831c399e269772661'],
      ['message digest', 'f96b697d7cb7938d525a2f31aaf161d0'],
      ['abcdefghijklmnopqrstuvwxyz', 'c3fcd3d76192e4007dfb496cca67e13b'],
      [
        'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789',
        'd174ab98d277d9f5a5611c2c9f419d9f',
      ],
      ['1234567890'.repeat(8), '57edf4a22be3c955ac49da2e2107b67a'],
    ];
    for (const [input, digest] of suite) expect(hex(await op('md5', enc(input)))).toBe(digest);
  });

  it('SHA-1 and SHA-2 match the FIPS 180 examples, the empty input and a million "a"', async () => {
    const two = enc('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq');
    const twoLong = enc(
      'abcdefghbcdefghicdefghijdefghijkefghijklfghijklmghijklmnhijklmnoijklmnopjklmnopqklmnopqrlmnopqrsmnopqrstnopqrstu',
    );
    expect(hex(await op('sha-1', two))).toBe('84983e441c3bd26ebaae4aa1f95129e5e54670f1');
    expect(hex(await op('sha-256', two))).toBe(
      '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
    );
    expect(hex(await op('sha-384', twoLong))).toBe(
      '09330c33f71147e83d192fc782cd1b4753111b173b3b05d22fa08086e3b0f712fcc7c71a557e2db966c3e9fa91746039',
    );
    expect(hex(await op('sha-512', twoLong))).toBe(
      '8e959b75dae313da8cf4f72814fc143f8f7779c6eb9f7fa17299aeadb6889018501d289e4900f7e4331b99dec4b5433ac7d329eeb6dd26545e96e55b874be909',
    );
    const empty = new Uint8Array(0);
    expect(hex(await op('sha-1', empty))).toBe('da39a3ee5e6b4b0d3255bfef95601890afd80709');
    expect(hex(await op('sha-384', empty))).toBe(
      '38b060a751ac96384cd9327eb1b1e36a21fdb71114be07434c0cc7bf63f6e1da274edebfe76f65fbd51ad2f14898b95b',
    );
    expect(hex(await op('sha-512', empty))).toBe(
      'cf83e1357eefb8bdf1542850d66d8007d620e4050b5715dc83f4a921d36ce9ce47d0d13c5d85f2b0ff8318d2877eec2f63b931bd47417a81a538327af927da3e',
    );
    expect(hex(await op('sha-1', million))).toBe('34aa973cd4c4daa4f61eeb2bdbad27316534016f');
    expect(hex(await op('sha-256', million))).toBe(
      'cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0',
    );
    expect(hex(await op('sha-384', million))).toBe(
      '9d0e1809716474cb086e834e310a4a1ced149e9c00f248527972cec5704c2a5b07b8b3dc38ecc4ebae97ddd87f3d8985',
    );
    expect(hex(await op('sha-512', million))).toBe(
      'e718483d0ce769644e2e42c7bc15b4638e1f98b13b2044285632a803afa973ebde0ff244877ea60a4cb0432ce577c31beb009c5c2c49aa2e4eadb217ad8cc09b',
    );
  });

  it('SHA3-256 matches the FIPS 202 examples, and BLAKE2b-512 of the empty input', async () => {
    expect(hex(await op('sha3-256', new Uint8Array(0)))).toBe(
      'a7ffc6f8bf1ed76651c14756a061d662f580ff4de43b49fa82d80a4b80f8434a',
    );
    expect(hex(await op('sha3-256', new Uint8Array(200).fill(0xa3)))).toBe(
      '79f38adec5c20307a98ef76e8324afbfd46cfd81b22e3973c65fa1bd9de31787',
    );
    expect(hex(await op('sha3-256', million))).toBe(
      '5c8875ae474a3634ba4fd55ec85bffd661f32aca75c6d699d0cdcb6c115891c1',
    );
    expect(hex(await op('blake2b', new Uint8Array(0)))).toBe(
      '786a02f742015903c6c6fd852552d272912f4740e15847618a86e217f71f5419d25e1031afee585313896444934eb04b903a685b1448b755d56f701afe9be2ce',
    );
  });

  it('BLAKE3 matches its official test vectors across chunk boundaries', async () => {
    // test_vectors.json of the BLAKE3 reference: input bytes 0, 1, …, 250, 0, 1, …
    const vectors: [number, string][] = [
      [1, '2d3adedff11b61f14c886e35afa036736dcd87a74d27b5c1510225d0f592e213'],
      [1023, '10108970eeda3eb932baac1428c7a2163b0e924c9a9e25b35bba72b28f70bd11'],
      [1024, '42214739f095a406f3fc83deb889744ac00df831c10daa55189b5d121c855af7'],
      [1025, 'd00278ae47eb27b34faecf67b4fe263f82d5412916c1ffd97c8cb7fb814b8444'],
      [2048, 'e776b6028c7cd22a4d0ba182a8bf62205d2ef576467e838ed6f2529b85fba24a'],
      [8193, 'bab6c09cb8ce8cf459261398d2e7aef35700bf488116ceb94a36d0f5f1b7bc3b'],
      [102400, 'bc3e3d41a1146b069abffad3c0d44860cf664390afce4d9661f7902e7943e085'],
    ];
    for (const [length, digest] of vectors) {
      const input = new Uint8Array(length).map((_, index) => index % 251);
      expect(hex(await op('blake3', input)), `length ${length}`).toBe(digest);
    }
  });

  it('HMAC matches RFC 4231 cases 3, 4, 6 and 7, keys longer than the block included', async () => {
    const data3 = new Uint8Array(50).fill(0xdd);
    expect(hex(await op('hmac', data3, { keyFormat: 'hex', key: 'aa'.repeat(20) }))).toBe(
      '773ea91e36800e46854db8ebd09181a72959098b3ef8c122d9635514ced565fe',
    );
    const key4 = '0102030405060708090a0b0c0d0e0f10111213141516171819';
    const data4 = new Uint8Array(50).fill(0xcd);
    expect(hex(await op('hmac', data4, { keyFormat: 'hex', key: key4 }))).toBe(
      '82558a389a443c0ea4cc819899f2083a85f0faa3e578f8077a2e3ff46729665b',
    );
    const long = 'aa'.repeat(131);
    const data6 = enc('Test Using Larger Than Block-Size Key - Hash Key First');
    expect(hex(await op('hmac', data6, { keyFormat: 'hex', key: long }))).toBe(
      '60e431591ee0b67f0d8a26aacbf5b77f8e0bc6213728c5140546040f0ee37f54',
    );
    expect(hex(await op('hmac', data6, { keyFormat: 'hex', key: long, hash: 'sha-512' }))).toBe(
      '80b24263c7c1a3ebb71493c1dd7be8b49b46d1f41b4aeec1121b013783f8f3526b56d037e05f2598bd0fd2215d6a1e5295e64f73f63f0aec8b915a985d786598',
    );
    const data7 = enc(
      'This is a test using a larger than block-size key and a larger than block-size data. The key needs to be hashed before being used by the HMAC algorithm.',
    );
    expect(hex(await op('hmac', data7, { keyFormat: 'hex', key: long }))).toBe(
      '9b09ffa71b942fcb27635fbcd5b0e944bfdc63644f0713938a7f51535c3a35e2',
    );
  });

  it('PBKDF2-SHA-256 matches RFC 7914 section 11', async () => {
    const one = await op('pbkdf2-sha256', enc('passwd'), {
      saltFormat: 'text',
      salt: 'salt',
      iterations: 1,
      length: 64,
    });
    expect(hex(one)).toBe(
      '55ac046e56e3089fec1691c22544b605f94185216dde0465e68b9d57c20dacbc49ca9cccf179b645991664b39d77ef317c71b845b1e30bd509112041d3a19783',
    );
    const many = await op('pbkdf2-sha256', enc('ignored'), {
      passwordFrom: 'field',
      password: 'Password',
      saltFormat: 'hex',
      salt: '4e61436c',
      iterations: 80_000,
      length: 64,
    });
    expect(hex(many)).toBe(
      '4ddcd8f60b98be21830cee5ef22701f9641a4418d04c0414aeff08876b34ab56a1d425a1225833549adb841b51c9b3176a272bdebba1d078478f62b397f33c8d',
    );
  });

  describe('AES', () => {
    // NIST SP 800-38A, appendix F: the four plaintext blocks.
    const plain = fromHex(
      '6bc1bee22e409f96e93d7e117393172aae2d8a571e03ac9c9eb76fac45af8e5130c81c46a35ce411e5fbc1191a0a52eff69f2445df4f9b17ad2b417be66c3710',
    );
    const keys = {
      128: '2b7e151628aed2a6abf7158809cf4f3c',
      192: '8e73b0f7da0e6452c810f32b809079e562f8ead2522c6b7b',
      256: '603deb1015ca71be2b73aef0857d77811f352c073b6108d72d9810a30914dff4',
    };
    const iv = '000102030405060708090a0b0c0d0e0f';

    it('CBC matches F.2.1, F.2.3 and F.2.5 in full, and adds one block of PKCS#7 padding', async () => {
      const expected = {
        128: '7649abac8119b246cee98e9b12e9197d5086cb9b507219ee95db113a917678b273bed6b8e3c1743b7116e69e222295163ff1caa1681fac09120eca307586e1a7',
        192: '4f021db243bc633d7178183a9fa071e8b4d9ada9ad7dedf4e5e738763f69145a571b242012fb7ae07fa9baac3df102e008b0e27988598881d920a9e64f5615cd',
        256: 'f58c4c04d6e5f1ba779eabfb5f7bfbd69cfc4e967edb808d679f777bc6702c7d39f23369a9d9bacfa530e26304231461b2eb05e2c39be9fcda6c19078c6a9d1b',
      };
      for (const bits of [128, 192, 256] as const) {
        const key = keys[bits];
        const bare = await op('aes-cbc-encrypt', plain, { key, iv, padding: 'none' });
        expect(hex(bare), `${bits}`).toBe(expected[bits]);
        expect(await op('aes-cbc-decrypt', bare, { key, iv, padding: 'none' })).toEqual(plain);
        const padded = await op('aes-cbc-encrypt', plain, { key, iv });
        expect(padded.length).toBe(80);
        expect(hex(padded.subarray(0, 64))).toBe(expected[bits]);
        // The padding block is a whole block of 0x10, chained from the last ciphertext block.
        const lastBlock = Buffer.from(expected[bits].slice(96), 'hex');
        const pad = Buffer.alloc(16, 0x10).map((byte, index) => byte ^ (lastBlock[index] ?? 0));
        const ecb = createCipheriv(`aes-${bits}-ecb`, fromHex(key), null).setAutoPadding(false);
        expect(hex(padded.subarray(64))).toBe(ecb.update(pad).toString('hex'));
        expect(await op('aes-cbc-decrypt', padded, { key, iv })).toEqual(plain);
      }
    });

    it('CTR matches F.5.1, F.5.3 and F.5.5 in full, with the counter block as typed', async () => {
      const counter = 'f0f1f2f3f4f5f6f7f8f9fafbfcfdfeff';
      const expected = {
        128: '874d6191b620e3261bef6864990db6ce9806f66b7970fdff8617187bb9fffdff5ae4df3edbd5d35e5b4f09020db03eab1e031dda2fbe03d1792170a0f3009cee',
        192: '1abc932417521ca24f2b0459fe7e6e0b090339ec0aa6faefd5ccc2c6f4ce8e941e36b26bd1ebc670d1bd1d665620abf74f78a7f6d29809585a97daec58c6b050',
        256: '601ec313775789a5b7a7f504bbf3d228f443e3ca4d62b59aca84e990cacaf5c52b0930daa23de94ce87017ba2d84988ddfc9c58db67aada613c2dd08457941a6',
      };
      for (const bits of [128, 192, 256] as const) {
        const key = keys[bits];
        const sealed = await op('aes-ctr-encrypt', plain, { key, counter });
        expect(hex(sealed), `${bits}`).toBe(expected[bits]);
        expect(await op('aes-ctr-decrypt', sealed, { key, counter })).toEqual(plain);
        // A partial last block is cut, not padded.
        expect(hex(await op('aes-ctr-encrypt', plain.subarray(0, 37), { key, counter }))).toBe(
          expected[bits].slice(0, 74),
        );
      }
      // The counter block counts as one 128-bit big-endian number, carrying across all 16 bytes.
      const carry = '00ffffffffffffffffffffffffffffff';
      const ours = await op('aes-ctr-encrypt', new Uint8Array(48), {
        key: keys[128],
        counter: carry,
      });
      const theirs = createCipheriv('aes-128-ctr', fromHex(keys[128]), fromHex(carry));
      expect(hex(ours)).toBe(theirs.update(new Uint8Array(48)).toString('hex'));
    });

    it('GCM matches NIST test cases 3, 4, 10 and 16: ciphertext, then the 16-byte tag', async () => {
      const key = 'feffe9928665731c6d6a8f9467308308';
      const nonce = 'cafebabefacedbaddecaf888';
      const p = fromHex(
        'd9313225f88406e5a55909c5aff5269a86a7a9531534f7da2e4c303d8a318a721c3c0c95956809532fcf0e2449a6b525b16aedf5aa0de657ba637b391aafd255',
      );
      const aad = 'feedfacedeadbeeffeedfacedeadbeefabaddad2';
      const cases: [string, Uint8Array, string, string][] = [
        [
          key,
          p,
          '',
          '42831ec2217774244b7221b784d0d49ce3aa212f2c02a4e035c17e2329aca12e21d514b25466931c7d8f6a5aac84aa051ba30b396a0aac973d58e091473f5985' +
            '4d5c2af327cd64a62cf35abd2ba6fab4',
        ],
        [
          key,
          p.subarray(0, 60),
          aad,
          '42831ec2217774244b7221b784d0d49ce3aa212f2c02a4e035c17e2329aca12e21d514b25466931c7d8f6a5aac84aa051ba30b396a0aac973d58e091' +
            '5bc94fbc3221a5db94fae95ae7121a47',
        ],
        [
          key + 'feffe9928665731c',
          p.subarray(0, 60),
          aad,
          '3980ca0b3c00e841eb06fac4872a2757859e1ceaa6efd984628593b40ca1e19c7d773d00c144c525ac619d18c84a3f4718e2448b2fe324d9ccda2710' +
            '2519498e80f1478f37ba55bd6d27618c',
        ],
        [
          key + key,
          p.subarray(0, 60),
          aad,
          '522dc1f099567d07f47f37a32a84427d643a8cdcbfe5c0c97598a2bd2555d1aa8cb08e48590dbb3da7b08b1056828838c5f61e6393ba7a0abcc9f662' +
            '76fc6ece0f4e1768cddf8853bb2d551b',
        ],
      ];
      for (const [caseKey, input, caseAad, sealed] of cases) {
        const ours = await op('aes-gcm-encrypt', input, { key: caseKey, nonce, aad: caseAad });
        expect(hex(ours)).toBe(sealed);
        expect(await op('aes-gcm-decrypt', ours, { key: caseKey, nonce, aad: caseAad })).toEqual(
          input,
        );
        // Changing only the last byte of the tag is refused.
        const changed = ours.slice();
        changed[changed.length - 1] = (changed.at(-1) ?? 0) ^ 0x80;
        expect(
          await failure('aes-gcm-decrypt', changed, { key: caseKey, nonce, aad: caseAad }),
        ).toContain(s.gcmTag);
      }
    });

    it('GCM with a 16-byte nonce agrees with a second implementation (GHASH of the nonce)', async () => {
      const key = '00112233445566778899aabbccddeeff';
      const nonce = '0f0e0d0c0b0a09080706050403020100';
      const input = enc('sixteen-byte nonce, 東京 😀');
      const cipher = createCipheriv('aes-128-gcm', fromHex(key), fromHex(nonce));
      const body = Buffer.concat([cipher.update(input), cipher.final()]);
      expect(hex(await op('aes-gcm-encrypt', input, { key, nonce }))).toBe(
        body.toString('hex') + cipher.getAuthTag().toString('hex'),
      );
    });

    it('takes keys and IVs written with spaces, colons and upper case', async () => {
      const spaced = keys[128].toUpperCase().replace(/(..)/g, '$1 ').trim();
      const colons = iv.replace(/(..)(?!$)/g, '$1:');
      expect(
        hex(await op('aes-cbc-encrypt', plain, { key: spaced, iv: colons, padding: 'none' })),
      ).toBe(
        '7649abac8119b246cee98e9b12e9197d5086cb9b507219ee95db113a917678b273bed6b8e3c1743b7116e69e222295163ff1caa1681fac09120eca307586e1a7',
      );
      expect(await failure('aes-cbc-encrypt', plain, { key: keys[128] + 'a', iv })).toContain(
        s.opCbcEncrypt,
      );
    });
  });

  it('opens what a site text tool writes, and writes what one opens', async () => {
    // What security/encrypt-text does: the envelope as one line of Base64, holding text.
    const fromTool = bytesToBase64(
      await encryptBytes(enc('note 📝'), 'pw', { kind: 'text' }, { iterations: 1000 }),
    );
    const run = await runRecipe(enc(fromTool), [
      step('base64-decode'),
      step('envelope-decrypt', { password: 'pw' }),
    ]);
    expect(run.failure).toBeNull();
    expect(dec(run.output)).toBe('note 📝');

    const made = await runRecipe(enc('back again'), [
      step('envelope-encrypt', { password: 'pw' }),
      step('base64-encode'),
    ]);
    const opened = await decryptBytes(base64ToBytes(dec(made.output)), 'pw');
    expect(opened.meta).toEqual({ kind: 'text' });
    expect(dec(opened.bytes)).toBe('back again');
    // The site's default strength, and its magic number, are what the step writes.
    const envelope = base64ToBytes(dec(made.output));
    expect(hex(envelope.subarray(0, 6))).toBe('89454e430101');
    expect(new DataView(envelope.buffer).getUint32(6)).toBe(600_000);
  });
});

describe('hostile input, checked independently', () => {
  it('reads hex with spaces, colons, 0x and upper case, and refuses odd or foreign digits', async () => {
    for (const written of ['DE AD be ef', 'de:ad:be:ef', '0xDEADBEEF', ' de\nad\tbe ef ']) {
      expect(hex(await op('hex-decode', enc(written))), written).toBe('deadbeef');
    }
    expect(await op('hex-decode', enc(''))).toEqual(new Uint8Array(0));
    // Between separators, a single digit is a byte of its own, as the summary says.
    expect(hex(await op('hex-decode', enc('de ad b')))).toBe('dead0b');
    expect(getOperation('hex-decode')?.summary).toContain('single digit between separators');
    for (const bad of ['abc', 'zz', 'dead b0b', '12 3g', '😀']) {
      expect(await failure('hex-decode', enc(bad)), bad).toContain(s.opHexDecode);
    }
  });

  it('reads Base64 with or without padding, in either alphabet, and refuses the rest', async () => {
    const bytes = Uint8Array.of(0xfb, 0xff, 0xbf, 0x00, 0x10);
    for (const written of ['+/+/ABA=', '+/+/ABA', '-_-_ABA', '-_-_ABA=', '+/+/\nABA=']) {
      expect(await op('base64-decode', enc(written)), written).toEqual(bytes);
    }
    expect(dec(await op('base64-encode', bytes))).toBe('+/+/ABA=');
    expect(dec(await op('base64-encode', bytes, { alphabet: 'url' }))).toBe('-_-_ABA');
    for (const bad of ['abcde', 'ab=cd', 'ab*d', 'é===']) {
      expect(await failure('base64-decode', enc(bad)), bad).toContain(s.opBase64Decode);
    }
    // Bytes that are not text at all are refused, not read through a replacement character.
    expect(await failure('base64-decode', Uint8Array.of(0x51, 0x51, 0xff, 0xff))).toContain(
      s.opBase64Decode,
    );
  });

  it('percent-decodes bytes that are not UTF-8 as bytes, and refuses broken escapes', async () => {
    expect(hex(await op('url-decode', enc('%FF%fe%00a+')))).toBe('fffe00612b');
    expect(hex(await op('url-decode', enc('%E6%9D%B1+x'), { plus: 'space' }))).toBe('e69db12078');
    expect(hex(await op('url-decode', Uint8Array.of(0xff, 0x25, 0x34, 0x31)))).toBe('ff41');
    for (const bad of ['%', '%4', '100%', '%zz', '%%41', '%4g']) {
      expect(await failure('url-decode', enc(bad)), bad).toContain(s.opUrlDecode);
    }
    expect(dec(await op('url-encode', enc('a b&c/é~')))).toBe('a%20b%26c%2F%C3%A9~');
  });

  it('refuses hostile recipe JSON without polluting anything', () => {
    const wrap = (stepsJson: string) => `{"format":"byte-recipe","version":1,"steps":${stepsJson}}`;
    const refused = [
      '{"format":"byte-recipe","version":1,"steps":[],"__proto__":{"polluted":true}}',
      '{"format":"byte-recipe","version":"1","steps":[]}',
      wrap('[{"op":"md5","__proto__":{"polluted":true}}]'),
      wrap('[{"op":"hmac","params":{"constructor":{"prototype":{"polluted":true}}}}]'),
      wrap('[{"op":"__proto__"}]'),
      wrap('[{"op":"toString"}]'),
      wrap('[{"op":"constructor"}]'),
      wrap('[{"op":"md5","enabled":1}]'),
      wrap('[{"op":5}]'),
      wrap('[null]'),
      wrap('[{"op":"pbkdf2-sha256","params":{"iterations":"600000"}}]'),
      wrap('[{"op":"pbkdf2-sha256","params":{"iterations":1e400}}]'),
      wrap('[{"op":"hmac","params":{"key":["a"]}}]'),
      wrap(JSON.stringify(new Array(10_000).fill({ op: 'md5' }))),
      wrap(`[{"op":"hmac","params":{"key":"${'a'.repeat(5 * 1024 * 1024)}"}}]`),
      'null',
      '"steps"',
    ];
    for (const json of refused) {
      expect(() => parseRecipe(json), json.slice(0, 80)).toThrow(ToolError);
    }
    expect(({} as { polluted?: boolean }).polluted).toBeUndefined();
    expect(Object.prototype).not.toHaveProperty('polluted');
  });

  it('stops a gzip file of a few megabytes that expands to gigabytes at the ceiling', async () => {
    // 256 members of 16 MiB of zeros each: about 4 MB that would decompress to 4 GiB.
    const member = gzipSync(new Uint8Array(16 * 1024 * 1024));
    const bomb = Buffer.concat(new Array<Buffer>(256).fill(member));
    expect(bomb.length).toBeLessThan(5 * 1024 * 1024);
    const started = Date.now();
    const run = await runRecipe(bomb, [step('gzip-decompress'), step('sha-256')]);
    expect(run.failure?.step).toBe(0);
    expect(run.failure?.reason).toBe(s.decompressedTooLarge('64 MB'));
    expect(Date.now() - started).toBeLessThan(10_000);
  });
});
