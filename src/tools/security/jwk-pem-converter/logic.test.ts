import { createHash, generateKeyPairSync, type KeyObject } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  oid,
  readOne,
  sequence,
  small,
  octetString,
  tlv,
  bitString,
  derNull,
  unsigned,
} from './der';
import {
  armor,
  completePublicPart,
  convert,
  keyFromCertificate,
  keyFromJwk,
  keyToPem,
  thumbprint,
} from './logic';
import type { Options } from './options';
import { s } from './strings';

const PKCS8: Options = { style: 'pkcs8', publicOnly: false, kid: false };
const TRADITIONAL: Options = { style: 'traditional', publicOnly: false, kid: false };

type Pair = { publicKey: KeyObject; privateKey: KeyObject };

function pairs(): Record<string, Pair> {
  return {
    rsa: generateKeyPairSync('rsa', { modulusLength: 1024 }),
    'P-256': generateKeyPairSync('ec', { namedCurve: 'P-256' }),
    'P-384': generateKeyPairSync('ec', { namedCurve: 'P-384' }),
    'P-521': generateKeyPairSync('ec', { namedCurve: 'P-521' }),
    secp256k1: generateKeyPairSync('ec', { namedCurve: 'secp256k1' }),
    ed25519: generateKeyPairSync('ed25519'),
    x25519: generateKeyPairSync('x25519'),
    ed448: generateKeyPairSync('ed448'),
    x448: generateKeyPairSync('x448'),
  };
}
const KEYS = pairs();

const pem = (key: KeyObject, type: 'spki' | 'pkcs8' | 'pkcs1' | 'sec1') =>
  (key.export({ type, format: 'pem' }) as string).trim();
const jwkOf = (key: KeyObject) => key.export({ format: 'jwk' });
const json = (value: unknown) => JSON.stringify(value);

async function out(text: string, options: Options = PKCS8): Promise<string> {
  return (await convert(text, options)).output.trim();
}

describe('JWK to PEM matches OpenSSL byte for byte', () => {
  for (const [name, pair] of Object.entries(KEYS)) {
    it(`${name}: private key as PKCS #8, public key as SPKI`, async () => {
      expect(await out(json(jwkOf(pair.privateKey)))).toBe(pem(pair.privateKey, 'pkcs8'));
      expect(await out(json(jwkOf(pair.publicKey)))).toBe(pem(pair.publicKey, 'spki'));
      expect(await out(json(jwkOf(pair.privateKey)), { ...PKCS8, publicOnly: true })).toBe(
        pem(pair.publicKey, 'spki'),
      );
    });
  }

  it('writes PKCS #1 for RSA and SEC 1 for EC in the traditional style', async () => {
    const rsa = KEYS.rsa!;
    expect(await out(json(jwkOf(rsa.privateKey)), TRADITIONAL)).toBe(pem(rsa.privateKey, 'pkcs1'));
    expect(await out(json(jwkOf(rsa.publicKey)), TRADITIONAL)).toBe(pem(rsa.publicKey, 'pkcs1'));
    const ec = KEYS['P-384']!;
    expect(await out(json(jwkOf(ec.privateKey)), TRADITIONAL)).toBe(pem(ec.privateKey, 'sec1'));
    // EC public keys have no older form; SPKI is written.
    expect(await out(json(jwkOf(ec.publicKey)), TRADITIONAL)).toBe(pem(ec.publicKey, 'spki'));
    const ed = KEYS.ed25519!;
    expect(await out(json(jwkOf(ed.privateKey)), TRADITIONAL)).toBe(pem(ed.privateKey, 'pkcs8'));
  });

  it('converts every key of a JWK Set, ignoring extra members', async () => {
    const set = {
      keys: [
        { ...jwkOf(KEYS.rsa!.publicKey), kid: 'a', use: 'sig', alg: 'RS256' },
        jwkOf(KEYS.ed25519!.publicKey),
      ],
    };
    const result = await convert(json(set), PKCS8);
    expect(result.count).toBe(2);
    expect(result.output.trim()).toBe(
      `${pem(KEYS.rsa!.publicKey, 'spki')}\n\n${pem(KEYS.ed25519!.publicKey, 'spki')}`,
    );
    expect(result.private).toBe(false);
  });

  it('handles a 4096-bit RSA key', async () => {
    const big = generateKeyPairSync('rsa', { modulusLength: 4096 });
    expect(await out(json(jwkOf(big.privateKey)))).toBe(pem(big.privateKey, 'pkcs8'));
    const back = JSON.parse(await out(pem(big.privateKey, 'pkcs1'))) as Record<string, string>;
    expect(back).toEqual(expect.objectContaining(jwkOf(big.privateKey)));
    // Finding two 2048-bit primes takes a random, often long time, more so on a busy machine.
  }, 120_000);

  it('pads EC coordinates that a library trimmed', () => {
    const jwk = jwkOf(KEYS['P-256']!.publicKey);
    const x = Buffer.from(jwk.x!, 'base64url');
    const key = keyFromJwk({ ...jwk, x: x.subarray(1).toString('base64url') });
    expect(key.kty === 'EC' && Buffer.from(key.x)).toEqual(
      Buffer.concat([Buffer.alloc(1), x.subarray(1)]),
    );
  });
});

describe('PEM to JWK matches OpenSSL', () => {
  const sorted = (value: object) => Object.fromEntries(Object.entries(value).sort());
  for (const [name, pair] of Object.entries(KEYS)) {
    it(`${name}: PKCS #8 and SPKI`, async () => {
      if (name === 'ed448' || name === 'x448') {
        // OpenSSL stores these without the public key, and Web Crypto cannot compute it.
        const crv = name === 'ed448' ? 'Ed448' : 'X448';
        await expect(out(pem(pair.privateKey, 'pkcs8'))).rejects.toThrow(
          new ToolError(s.cannotDeriveCurve(crv)),
        );
      } else {
        expect(sorted(JSON.parse(await out(pem(pair.privateKey, 'pkcs8'))))).toEqual(
          sorted(jwkOf(pair.privateKey)),
        );
      }
      expect(sorted(JSON.parse(await out(pem(pair.publicKey, 'spki'))))).toEqual(
        sorted(jwkOf(pair.publicKey)),
      );
    });
  }

  it('reads PKCS #1 and SEC 1 files', async () => {
    const rsa = KEYS.rsa!;
    expect(sorted(JSON.parse(await out(pem(rsa.privateKey, 'pkcs1'))))).toEqual(
      sorted(jwkOf(rsa.privateKey)),
    );
    expect(sorted(JSON.parse(await out(pem(rsa.publicKey, 'pkcs1'))))).toEqual(
      sorted(jwkOf(rsa.publicKey)),
    );
    const ec = KEYS['P-521']!;
    const withParams = `-----BEGIN EC PARAMETERS-----\nBgUrgQQAIw==\n-----END EC PARAMETERS-----\n${pem(ec.privateKey, 'sec1')}`;
    expect(sorted(JSON.parse(await out(withParams)))).toEqual(sorted(jwkOf(ec.privateKey)));
  });

  it('writes the public part only, and a JWK Set for several blocks', async () => {
    const text = `${pem(KEYS['P-256']!.privateKey, 'pkcs8')}\n${pem(KEYS.x25519!.privateKey, 'pkcs8')}`;
    const result = await convert(text, { ...PKCS8, publicOnly: true });
    const parsed = JSON.parse(result.output) as { keys: object[] };
    expect(parsed.keys.map(sorted)).toEqual([
      sorted(jwkOf(KEYS['P-256']!.publicKey)),
      sorted(jwkOf(KEYS.x25519!.publicKey)),
    ]);
    expect(result.private).toBe(false);
    expect((await convert(text, PKCS8)).private).toBe(true);
  });

  it('adds the RFC 7638 thumbprint as kid', async () => {
    const jwk = jwkOf(KEYS.rsa!.publicKey);
    const canonical = `{"e":"${jwk.e}","kty":"RSA","n":"${jwk.n}"}`;
    const expected = createHash('sha256').update(canonical).digest('base64url');
    const parsed = JSON.parse(
      await out(pem(KEYS.rsa!.privateKey, 'pkcs8'), { ...PKCS8, kid: true }),
    ) as {
      kid: string;
    };
    expect(parsed.kid).toBe(expected);
    const ec = jwkOf(KEYS['P-256']!.publicKey);
    const ecCanonical = `{"crv":"P-256","kty":"EC","x":"${ec.x}","y":"${ec.y}"}`;
    expect(await thumbprint(keyFromJwk(ec))).toBe(
      createHash('sha256').update(ecCanonical).digest('base64url'),
    );
  });

  it('computes RFC 7638 thumbprints when crypto.subtle is unavailable', async () => {
    const jwk = jwkOf(KEYS.rsa!.publicKey);
    const canonical = `{"e":"${jwk.e}","kty":"RSA","n":"${jwk.n}"}`;
    const expected = createHash('sha256').update(canonical).digest('base64url');
    vi.stubGlobal('crypto', {
      getRandomValues: globalThis.crypto.getRandomValues.bind(globalThis.crypto),
    });
    try {
      expect(await thumbprint(keyFromJwk(jwk))).toBe(expected);
      const parsed = JSON.parse(
        await out(pem(KEYS.rsa!.publicKey, 'spki'), { ...PKCS8, kid: true }),
      ) as { kid: string };
      expect(parsed.kid).toBe(expected);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('computes the public half when a private key was stored without it', async () => {
    const ed = jwkOf(KEYS.ed25519!.privateKey);
    // Node writes Ed25519 PKCS #8 without the public key, so the converter must compute it.
    const fromPem = JSON.parse(await out(pem(KEYS.ed25519!.privateKey, 'pkcs8'))) as { x: string };
    expect(fromPem.x).toBe(ed.x);
    const ec = jwkOf(KEYS['P-256']!.privateKey);
    const bare = sequence(
      small(1),
      octetString(Buffer.from(ec.d!, 'base64url')),
      tlv(0xa0, oid('1.2.840.10045.3.1.7')),
    );
    const parsed = JSON.parse(await out(armor('EC PRIVATE KEY', bare))) as { x: string; y: string };
    expect([parsed.x, parsed.y]).toEqual([ec.x, ec.y]);
  });

  it('says so when the public half cannot be computed', async () => {
    const d = Buffer.from(jwkOf(KEYS.ed448!.privateKey).d!, 'base64url');
    await expect(completePublicPart({ kty: 'OKP', crv: 'Ed448', d })).rejects.toThrow(
      new ToolError(s.cannotDeriveCurve('Ed448')),
    );
  });

  it('takes the public key out of a certificate', async () => {
    const spkiDer = KEYS['P-256']!.publicKey.export({ type: 'spki', format: 'der' });
    const name = sequence(); // an empty distinguished name is enough for the structure
    const tbs = sequence(
      tlv(0xa0, small(2)),
      small(7),
      sequence(oid('1.2.840.10045.4.3.2')),
      name,
      sequence(),
      name,
      spkiDer,
    );
    const certificate = sequence(
      tbs,
      sequence(oid('1.2.840.10045.4.3.2')),
      bitString(Uint8Array.of(1)),
    );
    const key = keyFromCertificate(readOne(certificate));
    expect(key.kty).toBe('EC');
    expect(JSON.parse(await out(armor('CERTIFICATE', certificate)))).toEqual(
      expect.objectContaining({ x: jwkOf(KEYS['P-256']!.publicKey).x }),
    );
  });

  it('accepts Windows line endings and text around the block', async () => {
    const block = pem(KEYS.rsa!.publicKey, 'spki').replace(/\n/g, '\r\n');
    const parsed = JSON.parse(await out(`Here is my key:\r\n${block}\r\nThanks`)) as { n: string };
    expect(parsed.n).toBe(jwkOf(KEYS.rsa!.publicKey).n);
  });
});

describe('errors', () => {
  const fails = (text: string, message: string, options: Options = PKCS8) =>
    expect(convert(text, options)).rejects.toThrow(new ToolError(message));

  it('explains input it cannot recognise', async () => {
    await fails('hello', s.unrecognised);
    await fails('{"kty": ', s.badJson);
    await fails('{"keys": []}', s.emptySet);
    await fails('{"a": 1}', s.notAJwk);
    await fails('{"kty":"oct","k":"AAAA"}', s.symmetric);
    await fails('{"kty":"DSA"}', s.unknownKty('DSA'));
    await fails('{"kty":"EC","crv":"P-192","x":"AA","y":"AA"}', s.unknownCurve('P-192'));
    await fails('{"kty":"RSA","n":"AQAB"}', s.missingMember('e'));
    await fails('{"kty":"RSA","n":"AQAB","e":"AQ=="}', s.badMember('e'));
    await fails('{"kty":"RSA","n":"AQAB","e":17}', s.badMember('e'));
    await fails('{"kty":"OKP","crv":"Ed25519","x":"AQAB"}', s.wrongSize('x'));
  });

  it('refuses an RSA private key without primes, unless only the public key is wanted', async () => {
    const { n, e, d } = jwkOf(KEYS.rsa!.privateKey);
    await fails(json({ kty: 'RSA', n, e, d }), s.rsaNeedsPrimes);
    expect(await out(json({ kty: 'RSA', n, e, d }), { ...PKCS8, publicOnly: true })).toBe(
      pem(KEYS.rsa!.publicKey, 'spki'),
    );
  });

  it('explains PEM it cannot convert', async () => {
    await fails('-----BEGIN PUBLIC KEY-----\n-----END PUBLIC KEY-----', s.badDer);
    await fails(
      '-----BEGIN PUBLIC KEY-----\n@@@\n-----END PUBLIC KEY-----',
      s.badPemBody('PUBLIC KEY'),
    );
    await fails(
      '-----BEGIN ENCRYPTED PRIVATE KEY-----\nMAA=\n-----END ENCRYPTED PRIVATE KEY-----',
      s.encrypted,
    );
    await fails(
      '-----BEGIN RSA PRIVATE KEY-----\nProc-Type: 4,ENCRYPTED\nDEK-Info: AES-128-CBC,00\n\nMAA=\n-----END RSA PRIVATE KEY-----',
      s.encrypted,
    );
    await fails(
      '-----BEGIN CERTIFICATE REQUEST-----\nMAA=\n-----END CERTIFICATE REQUEST-----',
      s.unsupportedLabel('CERTIFICATE REQUEST'),
    );
    await fails('-----BEGIN PUBLIC KEY-----\nMAA=\n-----END PRIVATE KEY-----', s.noPem);
    const dsa = armor(
      'PUBLIC KEY',
      sequence(sequence(oid('1.2.840.10040.4.1')), bitString(Uint8Array.of(1))),
    );
    await fails(dsa, s.unsupportedAlgorithm('1.2.840.10040.4.1'));
    const compressed = armor(
      'PUBLIC KEY',
      sequence(
        sequence(oid('1.2.840.10045.2.1'), oid('1.2.840.10045.3.1.7')),
        bitString(new Uint8Array(33).fill(2)),
      ),
    );
    await fails(compressed, s.compressedPoint);
  });

  it('survives hostile DER', async () => {
    // A length that claims more bytes than there are, and one of BER's indefinite form.
    await fails(armor('PUBLIC KEY', Uint8Array.of(0x30, 0x84, 0x7f, 0xff, 0xff, 0xff)), s.badDer);
    await fails(armor('PUBLIC KEY', Uint8Array.of(0x30, 0x80, 0x00, 0x00)), s.badDer);
    // Deep nesting.
    let deep = sequence();
    for (let level = 0; level < 2000; level += 1) deep = sequence(deep);
    await fails(armor('PUBLIC KEY', deep), s.badDer);
    // A negative modulus.
    const negative = armor(
      'RSA PUBLIC KEY',
      sequence(tlv(0x02, Uint8Array.of(0x80)), unsigned(Uint8Array.of(3))),
    );
    await fails(negative, s.badDer);
    // A JWK whose kty lives on the prototype only.
    await fails('{"__proto__": {"kty": "RSA"}}', s.notAJwk);
  });

  it('round-trips with keyToPem for every key', () => {
    for (const pair of Object.values(KEYS)) {
      const key = keyFromJwk(jwkOf(pair.privateKey));
      expect(keyToPem(key, 'pkcs8', false)).toBe(pem(pair.privateKey, 'pkcs8'));
    }
    expect(derNull()).toEqual(Uint8Array.of(5, 0));
  });

  it('scans repeated unclosed BEGIN markers in linear time and enforces MAX_BLOCKS', async () => {
    const { MAX_BLOCKS, readPemBlocks } = await import('./logic');
    const hostile = `${'-----BEGIN PUBLIC KEY-----\n'.repeat(20_000)}-----END OTHER-----`;
    const started = performance.now();
    expect(() => readPemBlocks(hostile)).toThrow(new ToolError(s.noPem));
    expect(performance.now() - started).toBeLessThan(1000);

    const one = pem(KEYS.ed25519!.publicKey, 'spki');
    const tooMany = Array.from({ length: MAX_BLOCKS + 1 }, () => one).join('\n');
    await fails(tooMany, s.tooManyBlocks(MAX_BLOCKS));
  });
});
