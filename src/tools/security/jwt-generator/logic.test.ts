import { createHmac, generateKeyPairSync } from 'node:crypto';
import { decodeProtectedHeader, importSPKI, jwtVerify } from 'jose';
import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { buildPayload, checkPem, makeThrowawayKey, signJwt, throwawayKey, type Alg } from './logic';
import { SAMPLE_PAYLOAD, type Options } from './options';
import { s } from './strings';

const NOW = 1_780_000_000;

const BASE: Options = {
  alg: 'HS256',
  payload: '{"sub":"user_1"}',
  issuedAt: false,
  expiresIn: 0,
  kid: '',
  keySource: 'own',
  secret: 'a-shared-secret-that-is-32-bytes!',
  secretEncoding: 'utf8',
  privateKey: '',
};

const pem = (type: 'rsa' | 'ec' | 'ed25519', extra: object = {}) =>
  generateKeyPairSync(
    type as 'rsa',
    {
      ...extra,
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
      publicKeyEncoding: { type: 'spki', format: 'pem' },
    } as never,
  ) as unknown as { privateKey: string; publicKey: string };

function b64url(text: string) {
  return Buffer.from(text).toString('base64url');
}

describe('signJwt with HMAC', () => {
  it('matches an HMAC computed independently with node:crypto', async () => {
    const { token } = await signJwt(BASE, NOW);
    const [header, payload, signature] = token.split('.');
    expect(header).toBe(b64url('{"alg":"HS256","typ":"JWT"}'));
    expect(payload).toBe(b64url('{"sub":"user_1"}'));
    const expected = createHmac('sha256', BASE.secret)
      .update(`${header}.${payload}`)
      .digest('base64url');
    expect(signature).toBe(expected);
  });

  it.each([
    ['HS384', 'sha384'],
    ['HS512', 'sha512'],
  ] as const)('signs %s', async (alg, hash) => {
    const secret = 'x'.repeat(64);
    const { token } = await signJwt({ ...BASE, alg, secret }, NOW);
    const [header, payload, signature] = token.split('.');
    expect(signature).toBe(
      createHmac(hash, secret).update(`${header}.${payload}`).digest('base64url'),
    );
  });

  it('decodes a Base64 secret', async () => {
    const bytes = Buffer.from(
      '00112233445566778899aabbccddeeff00112233445566778899aabbccddeeff',
      'hex',
    );
    const { token } = await signJwt(
      { ...BASE, secret: bytes.toString('base64'), secretEncoding: 'base64' },
      NOW,
    );
    const [header, payload, signature] = token.split('.');
    expect(signature).toBe(
      createHmac('sha256', bytes).update(`${header}.${payload}`).digest('base64url'),
    );
  });

  it('warns about a secret shorter than the hash, with its length in bytes', async () => {
    const result = await signJwt({ ...BASE, secret: 'pässwörd' }, NOW);
    expect(result.warning).toBe(s.shortSecret(10, 32));
    expect((await signJwt(BASE, NOW)).warning).toBeNull();
  });

  it('explains a missing or unreadable secret', async () => {
    await expect(signJwt({ ...BASE, secret: '' }, NOW)).rejects.toThrow(s.emptySecret);
    await expect(
      signJwt({ ...BASE, secret: '!!!', secretEncoding: 'base64' }, NOW),
    ).rejects.toThrow(s.badBase64Secret);
  });
});

describe('buildPayload', () => {
  it('adds iat and exp from the clock', () => {
    expect(buildPayload({ ...BASE, issuedAt: true, expiresIn: 60 }, NOW)).toEqual({
      sub: 'user_1',
      iat: NOW,
      exp: NOW + 3600,
    });
  });

  it('keeps Unicode, nested values and a __proto__ key as ordinary claims', () => {
    const payload = buildPayload(
      { ...BASE, payload: '{"name":"Zoë 🦊 東京","roles":["a"],"__proto__":{"admin":true}}' },
      NOW,
    );
    expect(payload.name).toBe('Zoë 🦊 東京');
    expect(Object.keys(payload)).toContain('__proto__');
    expect(({} as Record<string, unknown>).admin).toBeUndefined();
  });

  it('treats an empty payload as no claims', () => {
    expect(buildPayload({ ...BASE, payload: '  ' }, NOW)).toEqual({});
  });

  it('explains every bad payload', () => {
    expect(() => buildPayload({ ...BASE, payload: '{sub:1}' }, NOW)).toThrow(ToolError);
    expect(() => buildPayload({ ...BASE, payload: '[1,2]' }, NOW)).toThrow(s.notObject);
    expect(() => buildPayload({ ...BASE, payload: '"text"' }, NOW)).toThrow(s.notObject);
    expect(() => buildPayload({ ...BASE, payload: 'null' }, NOW)).toThrow(s.notObject);
    expect(() => buildPayload({ ...BASE, payload: '{"exp":"tomorrow"}' }, NOW)).toThrow(
      s.badClaim('exp'),
    );
    expect(() => buildPayload({ ...BASE, payload: `{"a":"${'x'.repeat(70_000)}"}` }, NOW)).toThrow(
      s.payloadTooLarge(64),
    );
  });

  it('parses the sample payload', () => {
    expect(buildPayload({ ...BASE, payload: SAMPLE_PAYLOAD }, NOW)).toMatchObject({
      sub: s.sampleSubject,
    });
  });
});

describe('signJwt with private keys', () => {
  const cases: [Alg, ReturnType<typeof pem>][] = [
    ['RS256', pem('rsa', { modulusLength: 2048 })],
    ['PS256', pem('rsa', { modulusLength: 2048 })],
    ['ES256', pem('ec', { namedCurve: 'P-256' })],
    ['EdDSA', pem('ed25519')],
  ];

  it.each(cases)('signs %s with a pasted PKCS#8 key that verifies', async (alg, keys) => {
    const { token } = await signJwt(
      { ...BASE, alg, privateKey: keys.privateKey, kid: ' key-1 ', issuedAt: true, expiresIn: 5 },
      NOW,
    );
    const publicKey = await importSPKI(keys.publicKey, alg);
    const { payload, protectedHeader } = await jwtVerify(token, publicKey, {
      currentDate: new Date(NOW * 1000),
    });
    expect(protectedHeader).toEqual({ alg, typ: 'JWT', kid: 'key-1' });
    expect(payload).toEqual({ sub: 'user_1', iat: NOW, exp: NOW + 300 });
  });

  it('refuses a key of the wrong type and a short RSA key', async () => {
    const ec384 = pem('ec', { namedCurve: 'P-384' }).privateKey;
    await expect(signJwt({ ...BASE, alg: 'ES256', privateKey: ec384 }, NOW)).rejects.toThrow(
      s.wrongKey('ES256'),
    );
    const rsa = pem('rsa', { modulusLength: 2048 }).privateKey;
    await expect(signJwt({ ...BASE, alg: 'EdDSA', privateKey: rsa }, NOW)).rejects.toThrow(
      s.wrongKey('EdDSA'),
    );
    const short = pem('rsa', { modulusLength: 1024 }).privateKey;
    await expect(signJwt({ ...BASE, alg: 'RS256', privateKey: short }, NOW)).rejects.toThrow(
      s.shortRsa,
    );
  });
});

describe('checkPem', () => {
  it('names the common wrong kinds of key', () => {
    expect(() => checkPem('')).toThrow(s.emptyKey);
    expect(() =>
      checkPem('-----BEGIN RSA PRIVATE KEY-----\nAA\n-----END RSA PRIVATE KEY-----'),
    ).toThrow(s.pkcs1Key);
    expect(() =>
      checkPem('-----BEGIN EC PRIVATE KEY-----\nAA\n-----END EC PRIVATE KEY-----'),
    ).toThrow(s.sec1Key);
    expect(() => checkPem('-----BEGIN ENCRYPTED PRIVATE KEY-----\nAA')).toThrow(s.encryptedKey);
    expect(() => checkPem('-----BEGIN PUBLIC KEY-----\nAA\n-----END PUBLIC KEY-----')).toThrow(
      s.publicKeyGiven,
    );
    expect(() => checkPem('just some text')).toThrow(s.notPem);
  });

  it('rejects a mangled PKCS#8 block when importing', async () => {
    const broken = '-----BEGIN PRIVATE KEY-----\nAAAA\n-----END PRIVATE KEY-----';
    await expect(signJwt({ ...BASE, alg: 'RS256', privateKey: broken }, NOW)).rejects.toThrow(
      s.wrongKey('RS256'),
    );
  });
});

describe('throwaway keys', () => {
  it.each(['HS256', 'HS512', 'RS256', 'ES256', 'EdDSA'] as Alg[])(
    'creates a %s key whose material verifies the token',
    async (alg) => {
      const result = await signJwt({ ...BASE, alg, keySource: 'random' }, NOW, makeThrowawayKey);
      expect(decodeProtectedHeader(result.token).alg).toBe(alg);
      const info = result.generated;
      if (!info) throw new Error('expected key material');
      const key =
        info.kind === 'secret'
          ? Buffer.from(info.secret, 'base64url')
          : await importSPKI(info.publicPem, alg);
      await expect(jwtVerify(result.token, key)).resolves.toBeTruthy();
      if (info.kind === 'secret')
        expect(Buffer.from(info.secret, 'base64url').length).toBeGreaterThanOrEqual(32);
      else expect(info.privatePem).toMatch(/^-----BEGIN PRIVATE KEY-----/);
    },
  );

  it('keeps one key per algorithm for the page', async () => {
    const first = await throwawayKey('ES256');
    expect(await throwawayKey('ES256')).toBe(first);
    expect(await throwawayKey('RS256')).not.toBe(first);
  });
});
