import { createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  checkComment,
  cleanJwk,
  formatKeyPair,
  generateKeyMaterial,
  jwkThumbprint,
  toSshKey,
  type KeyMaterial,
} from './logic';
import { mpint, publicBlob } from './openssh';

const hex = (text: string) => Uint8Array.from(Buffer.from(text, 'hex'));
const b64url = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64url');

// RFC 8032 §7.1, test 1.
const SEED = hex('9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60');
const PUBLIC = hex('d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a');

const rfcEd25519: KeyMaterial = {
  algorithm: 'ed25519',
  publicJwk: { kty: 'OKP', crv: 'Ed25519', x: b64url(PUBLIC) },
  privateJwk: { kty: 'OKP', crv: 'Ed25519', x: b64url(PUBLIC), d: b64url(SEED) },
  spki: new Uint8Array(),
  pkcs8: new Uint8Array(),
};

/** Reads the SSH wire format back, to check what the writer produced. */
class Reader {
  offset = 0;
  constructor(private readonly bytes: Uint8Array) {}
  u32(): number {
    const value = Buffer.from(this.bytes).readUInt32BE(this.offset);
    this.offset += 4;
    return value;
  }
  string(): Uint8Array {
    const length = this.u32();
    const value = this.bytes.subarray(this.offset, this.offset + length);
    this.offset += length;
    return value;
  }
  take(count: number): Uint8Array {
    const value = this.bytes.subarray(this.offset, this.offset + count);
    this.offset += count;
    return value;
  }
  text(): string {
    return Buffer.from(this.string()).toString('utf8');
  }
  get done(): boolean {
    return this.offset === this.bytes.length;
  }
}

function unarmor(text: string, label: string): Uint8Array {
  const lines = text.trim().split('\n');
  expect(lines[0]).toBe(`-----BEGIN ${label}-----`);
  expect(lines.at(-1)).toBe(`-----END ${label}-----`);
  return Uint8Array.from(Buffer.from(lines.slice(1, -1).join(''), 'base64'));
}

/** Parses an openssh-key-v1 file and returns the private section fields. */
function readPrivateFile(text: string, checkint: number) {
  const lines = text.trim().split('\n').slice(1, -1);
  for (const line of lines) expect(line.length).toBeLessThanOrEqual(70);
  const reader = new Reader(unarmor(text, 'OPENSSH PRIVATE KEY'));
  const magic = reader.take(15);
  expect(Buffer.from(magic).toString('latin1')).toBe('openssh-key-v1\0');
  expect(reader.text()).toBe('none');
  expect(reader.text()).toBe('none');
  expect(reader.string()).toHaveLength(0);
  expect(reader.u32()).toBe(1);
  const blob = reader.string();
  const section = reader.string();
  expect(reader.done).toBe(true);
  expect(section.length % 8).toBe(0);
  const inner = new Reader(section);
  expect(inner.u32()).toBe(checkint);
  expect(inner.u32()).toBe(checkint);
  return { blob, inner, section };
}

function checkPadding(inner: Reader, section: Uint8Array) {
  const rest = section.subarray(inner.offset);
  expect([...rest]).toEqual(Array.from({ length: rest.length }, (_, index) => index + 1));
  expect(rest.length).toBeLessThan(8);
}

describe('OpenSSH known answers', () => {
  it('writes the RFC 8032 Ed25519 key as ssh-keygen does', async () => {
    const pair = await formatKeyPair(
      rfcEd25519,
      'openssh',
      'test@example',
      crypto.subtle,
      0x01020304,
    );
    // Independently produced: `ssh-keygen -y -f` and `ssh-keygen -l -f` on the private key file.
    expect(pair.publicKey).toBe(
      'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAINdamAGCsQq31Uv+08lkBzoO4XLz2qYjJa8CGmj3B1Ea test@example\n',
    );
    expect(pair.fingerprint.value).toBe('SHA256:bbXpuKG6zhzdmnxq256TlqzFBzRl2f6OOg722cYNbU8');
    expect(pair.publicFilename).toBe('id_ed25519.pub');
    expect(pair.privateFilename).toBe('id_ed25519');

    const { blob, inner, section } = readPrivateFile(pair.privateKey, 0x01020304);
    expect([...blob]).toEqual([...publicBlob(toSshKey(rfcEd25519))]);
    expect(inner.text()).toBe('ssh-ed25519');
    expect([...inner.string()]).toEqual([...PUBLIC]);
    expect([...inner.string()]).toEqual([...SEED, ...PUBLIC]);
    expect(inner.text()).toBe('test@example');
    checkPadding(inner, section);
  });

  it('leaves the comment off the public line when there is none', async () => {
    const pair = await formatKeyPair(rfcEd25519, 'openssh', '   ', crypto.subtle, 7);
    expect(pair.publicKey).toBe(
      'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAINdamAGCsQq31Uv+08lkBzoO4XLz2qYjJa8CGmj3B1Ea\n',
    );
  });

  it('keeps a Unicode comment intact', async () => {
    const pair = await formatKeyPair(rfcEd25519, 'openssh', 'zoë@café 日本', crypto.subtle, 7);
    expect(pair.publicKey.trim().endsWith(' zoë@café 日本')).toBe(true);
    const { inner } = readPrivateFile(pair.privateKey, 7);
    inner.string();
    inner.string();
    inner.string();
    expect(inner.text()).toBe('zoë@café 日本');
  });
});

describe('JWK', () => {
  it('computes the RFC 8037 §A.3 thumbprint of the RFC 8032 key', async () => {
    expect(await jwkThumbprint(rfcEd25519.publicJwk, crypto.subtle)).toBe(
      'kPrK_qmxVWaYVA9wwBF6Iuo3vVzz7TxHCTwXBygrS4k',
    );
  });

  it('computes the RFC 7638 §3.1 thumbprint of its RSA example', async () => {
    const jwk = {
      kty: 'RSA',
      n: '0vx7agoebGcQSuuPiLJXZptN9nndrQmbXEps2aiAFbWhM78LhWx4cbbfAAtVT86zwu1RK7aPFFxuhDR1L6tSoc_BJECPebWKRXjBZCiFV4n3oknjhMstn64tZ_2W-5JsGY4Hc5n9yBXArwl93lqt7_RN5w6Cf0h4QyQ5v-65YGjQR0_FDW2QvzqY368QQMicAtaSqzs8KJZgnYb9c7d0zgdAZHzu6qMQvRL5hajrn1n91CbOpbISD08qNLyrdkt-bFTWhAI4vMQFh6WeZu0fM4lFd2NcRwr3XPksINHaQ-G_xBniIqbw0Ls1jF44-csFCur-kEgU8awapJzKnqDKgw',
      e: 'AQAB',
      alg: 'RS256',
      kid: '2011-04-29',
    };
    expect(await jwkThumbprint(jwk, crypto.subtle)).toBe(
      'NzbLsXh8uDCcd-6MNwXF4W_7noWXFZAfHkxZsRGC9Xs',
    );
  });

  it('drops Web Crypto bookkeeping and adds the kid', () => {
    const text = cleanJwk(
      { ...rfcEd25519.privateJwk, key_ops: ['sign'], ext: true, alg: 'Ed25519' },
      'abc',
      true,
    );
    expect(JSON.parse(text)).toEqual({
      kid: 'abc',
      kty: 'OKP',
      crv: 'Ed25519',
      x: b64url(PUBLIC),
      d: b64url(SEED),
    });
    expect(JSON.parse(cleanJwk(rfcEd25519.privateJwk, 'abc', false))).not.toHaveProperty('d');
  });
});

describe('mpint', () => {
  it('follows RFC 4251 §5', () => {
    // The RFC's own examples.
    expect(Buffer.from(mpint(new Uint8Array())).toString('hex')).toBe('00000000');
    expect(Buffer.from(mpint(hex('09a378f9b2e332a7'))).toString('hex')).toBe(
      '0000000809a378f9b2e332a7',
    );
    expect(Buffer.from(mpint(hex('80'))).toString('hex')).toBe('000000020080');
    // Leading zeros are stripped, and zero itself is empty.
    expect(Buffer.from(mpint(hex('000001'))).toString('hex')).toBe('0000000101');
    expect(Buffer.from(mpint(hex('0000'))).toString('hex')).toBe('00000000');
  });
});

describe('generated keys (Web Crypto in Node)', () => {
  const algorithms = ['ed25519', 'ecdsa-p256', 'ecdsa-p384', 'rsa-2048'] as const;

  for (const algorithm of algorithms) {
    it(`${algorithm}: PEM halves are a working pair`, async () => {
      const material = await generateKeyMaterial(algorithm);
      const pair = await formatKeyPair(material, 'pem', '');
      expect(pair.publicKey.startsWith('-----BEGIN PUBLIC KEY-----\n')).toBe(true);
      expect(pair.privateKey.startsWith('-----BEGIN PRIVATE KEY-----\n')).toBe(true);
      for (const line of pair.privateKey.trim().split('\n')) {
        expect(line.length).toBeLessThanOrEqual(64);
      }
      const publicKey = createPublicKey(pair.publicKey);
      const privateKey = createPrivateKey(pair.privateKey);
      const message = Buffer.from('hello');
      const hash = algorithm === 'ed25519' ? null : 'sha256';
      expect(verify(hash, message, publicKey, sign(hash, message, privateKey))).toBe(true);
      expect(pair.publicFilename).toBe(`${algorithm}-public.pem`);
      expect(pair.fingerprint.value).toMatch(/^[A-Za-z0-9+/]{43}=$/);
    });

    it(`${algorithm}: OpenSSH blob carries the same public key`, async () => {
      const material = await generateKeyMaterial(algorithm);
      const pair = await formatKeyPair(material, 'openssh', 'me@host', crypto.subtle, 42);
      const [type, body, comment] = pair.publicKey.trim().split(' ');
      expect(comment).toBe('me@host');
      const blob = new Reader(Uint8Array.from(Buffer.from(body ?? '', 'base64')));
      expect(blob.text()).toBe(type);
      const jwk = createPrivateKey({
        key: Buffer.from(material.pkcs8),
        format: 'der',
        type: 'pkcs8',
      }).export({ format: 'jwk' });
      if (algorithm === 'ed25519') {
        expect(type).toBe('ssh-ed25519');
        expect(b64url(blob.string())).toBe(jwk.x);
      } else if (algorithm.startsWith('ecdsa')) {
        const curve = algorithm === 'ecdsa-p256' ? 'nistp256' : 'nistp384';
        expect(type).toBe(`ecdsa-sha2-${curve}`);
        expect(blob.text()).toBe(curve);
        const point = blob.string();
        const size = curve === 'nistp256' ? 32 : 48;
        expect(point[0]).toBe(4);
        expect(b64url(point.subarray(1, 1 + size))).toBe(jwk.x);
        expect(b64url(point.subarray(1 + size))).toBe(jwk.y);
      } else {
        expect(type).toBe('ssh-rsa');
        expect(Buffer.from(blob.string()).toString('hex')).toBe('010001');
        const n = blob.string();
        expect(n[0]).toBe(0);
        expect(b64url(n.subarray(1))).toBe(jwk.n);
      }
      expect(blob.done).toBe(true);
      expect(pair.fingerprint.value).toMatch(/^SHA256:[A-Za-z0-9+/]{43}$/);

      const { blob: inFile, inner, section } = readPrivateFile(pair.privateKey, 42);
      expect(Buffer.from(inFile).toString('base64')).toBe(body);
      expect(inner.text()).toBe(type);
      if (algorithm === 'rsa-2048') {
        const fields = Array.from({ length: 6 }, () => inner.string());
        const [n, e, d, qi, p, q] = fields.map((field) =>
          BigInt(`0x${Buffer.from(field).toString('hex') || '0'}`),
        );
        expect((p ?? 0n) * (q ?? 0n)).toBe(n);
        expect(e).toBe(65537n);
        expect(((qi ?? 0n) * (q ?? 0n)) % (p ?? 1n)).toBe(1n);
        expect(d).toBeGreaterThan(0n);
      } else if (algorithm === 'ed25519') {
        inner.string();
        expect(inner.string()).toHaveLength(64);
      } else {
        inner.string();
        inner.string();
        inner.string();
      }
      expect(inner.text()).toBe('me@host');
      checkPadding(inner, section);
    });
  }

  it('JWK halves import into node:crypto and share a kid', async () => {
    const material = await generateKeyMaterial('ecdsa-p256');
    const pair = await formatKeyPair(material, 'jwk', '');
    const publicJwk = JSON.parse(pair.publicKey);
    const privateJwk = JSON.parse(pair.privateKey);
    expect(publicJwk.kid).toBe(privateJwk.kid);
    expect(publicJwk.kid).toBe(pair.fingerprint.value);
    expect(publicJwk).not.toHaveProperty('d');
    expect(publicJwk).not.toHaveProperty('key_ops');
    const message = Buffer.from('jwk');
    const signature = sign('sha256', message, createPrivateKey({ key: privateJwk, format: 'jwk' }));
    expect(
      verify('sha256', message, createPublicKey({ key: publicJwk, format: 'jwk' }), signature),
    ).toBe(true);
    expect(pair.privateFilename).toBe('ecdsa-p256-private.jwk.json');
  });

  it('makes a new key every time', async () => {
    const one = await generateKeyMaterial('ed25519');
    const two = await generateKeyMaterial('ed25519');
    expect(one.privateJwk.d).not.toBe(two.privateJwk.d);
  });

  it('makes RSA keys of the requested size', async () => {
    const material = await generateKeyMaterial('rsa-3072');
    expect(Buffer.from(material.publicJwk.n ?? '', 'base64url')).toHaveLength(384);
  }, 30_000);
});

describe('errors', () => {
  it('explains a browser without Ed25519', async () => {
    const subtle = {
      generateKey: () => Promise.reject(new DOMException('Unsupported', 'NotSupportedError')),
    } as unknown as SubtleCrypto;
    await expect(generateKeyMaterial('ed25519', subtle)).rejects.toThrow(
      'This browser cannot create Ed25519 keys yet. Update it, or choose ECDSA or RSA, which every current browser supports.',
    );
    await expect(generateKeyMaterial('ecdsa-p256', subtle)).rejects.toThrow('Unsupported');
  });

  it('refuses a comment that would break the key line', () => {
    expect(() => checkComment('a\nb')).toThrow(ToolError);
    expect(() => checkComment('a\tb')).toThrow(
      'The comment must fit on one line: remove line breaks and tabs.',
    );
    expect(() => checkComment('x'.repeat(201))).toThrow(
      'Keep the comment to 200 characters or fewer.',
    );
    expect(checkComment('  me@host  ')).toBe('me@host');
    expect(checkComment('👍'.repeat(200))).toHaveLength(400);
  });
});
