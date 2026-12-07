import { createCipheriv, createDecipheriv, pbkdf2Sync } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { ToolError } from '@/lib/errors';
import {
  DEFAULT_CHUNK_SIZE,
  DEFAULT_ITERATIONS,
  HEADER_BYTES,
  MAGIC,
  blobSource,
  bytesSource,
  createKeyCache,
  decrypt,
  decryptBytes,
  deriveKeyBytes,
  encrypt,
  encryptBytes,
  looksEncrypted,
  type Meta,
  type RandomBytes,
} from './index';
import { s } from './strings';

const FAST = { iterations: 1_000 };
const text = (value: string) => new TextEncoder().encode(value);
const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString('hex');

/** Hands out a fixed salt, then a fixed nonce prefix. */
function fixedRandom(salt: Uint8Array, prefix: Uint8Array): RandomBytes {
  const queue = [salt, prefix];
  return (length) => {
    const next = queue.shift();
    if (!next || next.length !== length) throw new Error('unexpected random request');
    return Uint8Array.from(next);
  };
}

/** An independent implementation of the format with node:crypto, from the layout comment. */
function nodeEnvelope(
  password: string,
  meta: Meta,
  content: Uint8Array,
  salt: Uint8Array,
  prefix: Uint8Array,
  iterations: number,
  chunkSize: number,
): Buffer {
  const key = pbkdf2Sync(password.normalize('NFC'), salt, iterations, 32, 'sha256');
  const header = Buffer.alloc(HEADER_BYTES);
  header.set(MAGIC, 0);
  header[4] = 1;
  header[5] = 1;
  header.writeUInt32BE(iterations, 6);
  header.set(salt, 10);
  header.writeUInt32BE(chunkSize, 26);
  header.set(prefix, 30);
  const records: Buffer[] = [];
  const seal = (index: number, plain: Uint8Array, last: boolean) => {
    const iv = Buffer.concat([prefix, Buffer.alloc(4)]);
    iv.writeUInt32BE(index, 8);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(Buffer.concat([header, Buffer.from([last ? 1 : 0])]));
    const body = Buffer.concat([cipher.update(plain), cipher.final(), cipher.getAuthTag()]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(body.length);
    records.push(length, body);
  };
  seal(0, Buffer.from(JSON.stringify(meta)), false);
  let offset = 0;
  let index = 1;
  do {
    const piece = content.subarray(offset, offset + chunkSize);
    offset += piece.length;
    seal(index, piece, offset >= content.length);
    index += 1;
  } while (offset < content.length);
  return Buffer.concat([header, ...records]);
}

const SALT = Uint8Array.from({ length: 16 }, (_, i) => i);
const PREFIX = Uint8Array.from({ length: 8 }, (_, i) => 0xa0 + i);

describe('deriveKeyBytes', () => {
  it('matches the published PBKDF2-HMAC-SHA256 vectors', async () => {
    const salt = text('salt');
    expect(hex(await deriveKeyBytes('password', salt, 1))).toBe(
      '120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b',
    );
    expect(hex(await deriveKeyBytes('password', salt, 4096))).toBe(
      'c5e478d59288c841aa530db6845c4c8d962893a001ce4e11a4963873aa98134a',
    );
  });

  it('normalises the password to NFC', async () => {
    const composed = 'café';
    const decomposed = 'café';
    expect(hex(await deriveKeyBytes(composed, SALT, 1000))).toBe(
      hex(await deriveKeyBytes(decomposed, SALT, 1000)),
    );
  });

  it('refuses an empty password', async () => {
    await expect(deriveKeyBytes('', SALT, 1000)).rejects.toThrow(s.noPassword);
  });
});

describe('encrypt', () => {
  it('writes exactly what an independent implementation writes', async () => {
    const content = text('Meet at the north gate at 07:30. ☕ Привет 😀');
    const meta: Meta = { kind: 'text' };
    const ours = await encryptBytes(content, 'correct horse', meta, {
      ...FAST,
      random: fixedRandom(SALT, PREFIX),
    });
    expect(hex(ours)).toBe(
      hex(nodeEnvelope('correct horse', meta, content, SALT, PREFIX, 1000, DEFAULT_CHUNK_SIZE)),
    );
  });

  it('matches across chunk boundaries and for empty content', async () => {
    const meta: Meta = { kind: 'file', name: 'report.pdf', type: 'application/pdf' };
    for (const size of [0, 1, 1023, 1024, 1025, 4096, 5000]) {
      const content = Uint8Array.from({ length: size }, (_, i) => (i * 31) & 0xff);
      const ours = await encryptBytes(content, 'pw', meta, {
        ...FAST,
        chunkSize: 1024,
        random: fixedRandom(SALT, PREFIX),
      });
      expect(hex(ours)).toBe(hex(nodeEnvelope('pw', meta, content, SALT, PREFIX, 1000, 1024)));
    }
  });

  it('starts with the magic number and uses fresh salt and nonce each time', async () => {
    const a = await encryptBytes(text('same'), 'pw', { kind: 'text' }, FAST);
    const b = await encryptBytes(text('same'), 'pw', { kind: 'text' }, FAST);
    expect(looksEncrypted(a)).toBe(true);
    expect(hex(a)).not.toBe(hex(b));
  });

  it('uses the default iterations unless told otherwise', async () => {
    const envelope = await encryptBytes(text('x'), 'pw', { kind: 'text' });
    expect(Buffer.from(envelope).readUInt32BE(6)).toBe(DEFAULT_ITERATIONS);
    expect((await decryptBytes(envelope, 'pw')).bytes).toEqual(text('x'));
  });

  it('reports progress and stops when cancelled', async () => {
    const content = new Uint8Array(10 * 1024);
    const seen: number[] = [];
    await encrypt(
      bytesSource(content),
      'pw',
      { kind: 'text' },
      {
        ...FAST,
        chunkSize: 1024,
        onProgress: (f) => seen.push(f),
      },
    );
    expect(seen).toHaveLength(10);
    expect(seen.at(-1)).toBe(1);

    const controller = new AbortController();
    const run = encrypt(
      bytesSource(content),
      'pw',
      { kind: 'text' },
      {
        ...FAST,
        chunkSize: 1024,
        signal: controller.signal,
        onProgress: () => controller.abort(),
      },
    );
    await expect(run).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('refuses an empty password', async () => {
    await expect(encryptBytes(text('x'), '', { kind: 'text' }, FAST)).rejects.toThrow(s.noPassword);
  });
});

describe('decrypt', () => {
  const meta: Meta = { kind: 'file', name: 'notes 📝.txt', type: 'text/plain' };

  it('opens what an independent implementation wrote', async () => {
    const content = text('Line one\nLínea dos\n第三行\n');
    const envelope = nodeEnvelope('пароль 🔑', meta, content, SALT, PREFIX, 1000, 1024);
    const result = await decryptBytes(envelope, 'пароль 🔑');
    expect(result.meta).toEqual(meta);
    expect(new TextDecoder().decode(result.bytes)).toBe('Line one\nLínea dos\n第三行\n');
  });

  it('round-trips large content through Blobs in many chunks', async () => {
    const content = Uint8Array.from({ length: 3 * 1024 * 1024 + 17 }, (_, i) => (i * 7) & 0xff);
    const parts = await encrypt(blobSource(new Blob([content])), 'pw', meta, {
      ...FAST,
      chunkSize: 64 * 1024,
    });
    const back = await decrypt(blobSource(new Blob(parts)), 'pw');
    expect(back.meta).toEqual(meta);
    expect(Buffer.compare(Buffer.concat(back.parts), Buffer.from(content))).toBe(0);
  });

  it('hands parts to onPart instead of collecting them', async () => {
    const content = Uint8Array.from({ length: 2500 }, (_, i) => i & 0xff);
    const sealed: Uint8Array[] = [];
    const kept = await encrypt(bytesSource(content), 'pw', meta, {
      ...FAST,
      chunkSize: 1024,
      onPart: (part) => sealed.push(part),
    });
    expect(kept).toEqual([]);
    expect(sealed).toHaveLength(9);
    const opened: Uint8Array[] = [];
    const back = await decrypt(bytesSource(Buffer.concat(sealed)), 'pw', {
      onPart: (part) => opened.push(part),
    });
    expect(back.parts).toEqual([]);
    expect(Buffer.compare(Buffer.concat(opened), Buffer.from(content))).toBe(0);
  });

  it('round-trips empty content', async () => {
    const envelope = await encryptBytes(new Uint8Array(0), 'pw', meta, FAST);
    expect((await decryptBytes(envelope, 'pw')).bytes).toHaveLength(0);
  });

  it('says the password is wrong', async () => {
    const envelope = await encryptBytes(text('secret'), 'right', meta, FAST);
    await expect(decryptBytes(envelope, 'wrong')).rejects.toMatchObject({
      message: s.wrongPassword,
      detail: s.wrongPasswordDetail,
    });
    await expect(decryptBytes(envelope, 'Right')).rejects.toThrow(s.wrongPassword);
  });

  it('refuses an empty password before reading anything', async () => {
    await expect(decryptBytes(new Uint8Array(0), '')).rejects.toThrow(s.noPassword);
  });

  it('recognises data it did not write', async () => {
    await expect(decryptBytes(text('hello world, this is plain text'), 'pw')).rejects.toThrow(
      s.notEncrypted,
    );
    await expect(decryptBytes(new Uint8Array(0), 'pw')).rejects.toThrow(s.notEncrypted);
    await expect(decryptBytes(Uint8Array.of(0x89, 0x45), 'pw')).rejects.toThrow(s.notEncrypted);
  });

  it('notices a header cut short', async () => {
    const envelope = await encryptBytes(text('x'), 'pw', meta, FAST);
    await expect(decryptBytes(envelope.slice(0, 20), 'pw')).rejects.toThrow(s.tooShort);
    await expect(decryptBytes(envelope.slice(0, HEADER_BYTES), 'pw')).rejects.toThrow(s.tooShort);
  });

  it('refuses versions and methods it does not know', async () => {
    const envelope = await encryptBytes(text('x'), 'pw', meta, FAST);
    const future = envelope.slice();
    future[4] = 2;
    await expect(decryptBytes(future, 'pw')).rejects.toThrow(s.unsupportedVersion(2));
    const kdf = envelope.slice();
    kdf[5] = 9;
    await expect(decryptBytes(kdf, 'pw')).rejects.toThrow(s.unsupportedKdf);
  });

  it('refuses a forged header that would take forever or allocate too much', async () => {
    const envelope = Buffer.from(await encryptBytes(text('x'), 'pw', meta, FAST));
    const slow = Buffer.from(envelope);
    slow.writeUInt32BE(0xffffffff, 6);
    await expect(decryptBytes(slow, 'pw')).rejects.toThrow(s.damagedHeader);
    const weak = Buffer.from(envelope);
    weak.writeUInt32BE(1, 6);
    await expect(decryptBytes(weak, 'pw')).rejects.toThrow(s.damagedHeader);
    const huge = Buffer.from(envelope);
    huge.writeUInt32BE(0x7fffffff, 26);
    await expect(decryptBytes(huge, 'pw')).rejects.toThrow(s.damagedHeader);
    const lying = Buffer.from(envelope);
    lying.writeUInt32BE(0xffffffff, HEADER_BYTES);
    await expect(decryptBytes(lying, 'pw')).rejects.toThrow(s.wrongPassword);
  });

  it('detects a changed header field the format authenticates', async () => {
    const envelope = Buffer.from(await encryptBytes(text('x'), 'pw', meta, FAST));
    envelope.writeUInt32BE(2048, 26);
    await expect(decryptBytes(envelope, 'pw')).rejects.toThrow(s.wrongPassword);
  });

  it('detects a flipped bit in the content', async () => {
    const content = new Uint8Array(3000);
    const envelope = await encryptBytes(content, 'pw', meta, { ...FAST, chunkSize: 1024 });
    const flipped = envelope.slice();
    flipped[flipped.length - 20] = (flipped[flipped.length - 20] ?? 0) ^ 1;
    await expect(decryptBytes(flipped, 'pw')).rejects.toThrow(s.damaged);
  });

  it('detects content cut short at a record boundary, and anywhere else', async () => {
    const content = new Uint8Array(3000);
    const parts = await encrypt(bytesSource(content), 'pw', meta, { ...FAST, chunkSize: 1024 });
    // header, then (length, body) pairs: meta, three content chunks.
    const withoutLast = Buffer.concat(parts.slice(0, -2));
    await expect(decryptBytes(withoutLast, 'pw')).rejects.toThrow(s.truncated);
    const onlyMeta = Buffer.concat(parts.slice(0, 3));
    await expect(decryptBytes(onlyMeta, 'pw')).rejects.toThrow(s.truncated);
    const whole = Buffer.concat(parts);
    await expect(decryptBytes(whole.subarray(0, whole.length - 5), 'pw')).rejects.toThrow(
      s.truncated,
    );
  });

  it('detects records swapped or data added after the end', async () => {
    const content = Uint8Array.from({ length: 3000 }, (_, i) => i & 0xff);
    const parts = await encrypt(bytesSource(content), 'pw', meta, { ...FAST, chunkSize: 1024 });
    const swapped = Buffer.concat([
      ...parts.slice(0, 3),
      ...parts.slice(5, 7),
      ...parts.slice(3, 5),
      ...parts.slice(7),
    ]);
    await expect(decryptBytes(swapped, 'pw')).rejects.toThrow(s.damaged);
    const extra = Buffer.concat([...parts, Uint8Array.of(1, 2, 3)]);
    await expect(decryptBytes(extra, 'pw')).rejects.toThrow(s.trailing);
    const appended = Buffer.concat([...parts, ...parts.slice(-2)]);
    await expect(decryptBytes(appended, 'pw')).rejects.toThrow(s.trailing);
  });

  it('refuses a description that is not one it wrote', async () => {
    const forged = nodeEnvelope(
      'pw',
      { kind: 'other' } as unknown as Meta,
      text('x'),
      SALT,
      PREFIX,
      1000,
      1024,
    );
    await expect(decryptBytes(forged, 'pw')).rejects.toThrow(s.badMetadata);
    const proto = nodeEnvelope(
      'pw',
      JSON.parse('{"__proto__":{"kind":"text"}}') as Meta,
      text('x'),
      SALT,
      PREFIX,
      1000,
      1024,
    );
    await expect(decryptBytes(proto, 'pw')).rejects.toThrow(s.badMetadata);
  });
});

describe('createKeyCache', () => {
  it('derives once per password, and again when it changes', async () => {
    const keys = createKeyCache();
    let salts = 0;
    const random: RandomBytes = (length) => {
      if (length === 16) salts += 1;
      return new Uint8Array(length).fill(salts);
    };
    const a = await encryptBytes(text('one'), 'pw', { kind: 'text' }, { ...FAST, keys, random });
    const b = await encryptBytes(text('two'), 'pw', { kind: 'text' }, { ...FAST, keys, random });
    expect(salts).toBe(1);
    await encryptBytes(text('two'), 'pw2', { kind: 'text' }, { ...FAST, keys, random });
    expect(salts).toBe(2);
    expect(new TextDecoder().decode((await decryptBytes(a, 'pw', { keys })).bytes)).toBe('one');
    expect(new TextDecoder().decode((await decryptBytes(b, 'pw', { keys })).bytes)).toBe('two');
    await expect(decryptBytes(b, 'nope', { keys })).rejects.toThrow(s.wrongPassword);
    keys.clear();
  });

  it('refuses an empty password', () => {
    expect(() => createKeyCache().forEncrypt('', 1000, () => new Uint8Array(16))).toThrow(
      s.noPassword,
    );
  });
});

describe('node cross-check of decryption output', () => {
  it('node:crypto opens a record the engine sealed', async () => {
    const envelope = Buffer.from(
      await encryptBytes(
        text('abc'),
        'pw',
        { kind: 'text' },
        {
          ...FAST,
          random: fixedRandom(SALT, PREFIX),
        },
      ),
    );
    const key = pbkdf2Sync('pw', SALT, 1000, 32, 'sha256');
    const header = envelope.subarray(0, HEADER_BYTES);
    const metaLength = envelope.readUInt32BE(HEADER_BYTES);
    const at = HEADER_BYTES + 4 + metaLength;
    const length = envelope.readUInt32BE(at);
    const body = envelope.subarray(at + 4, at + 4 + length);
    const iv = Buffer.concat([PREFIX, Buffer.from([0, 0, 0, 1])]);
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAAD(Buffer.concat([header, Buffer.from([1])]));
    decipher.setAuthTag(body.subarray(body.length - 16));
    const plain = Buffer.concat([
      decipher.update(body.subarray(0, body.length - 16)),
      decipher.final(),
    ]);
    expect(plain.toString()).toBe('abc');
  });
});

describe('without Web Crypto', () => {
  it('throws a localized ToolError when crypto.subtle is unavailable', async () => {
    const envelope = await encryptBytes(text('secret'), 'pw', { kind: 'text' }, FAST);
    vi.stubGlobal('crypto', {
      getRandomValues: globalThis.crypto.getRandomValues.bind(globalThis.crypto),
    });
    try {
      await expect(deriveKeyBytes('pw', SALT, 1000)).rejects.toThrow(new ToolError(s.noWebCrypto));
      await expect(encryptBytes(text('secret'), 'pw', { kind: 'text' }, FAST)).rejects.toThrow(
        new ToolError(s.noWebCrypto),
      );
      await expect(decryptBytes(envelope, 'pw')).rejects.toThrow(new ToolError(s.noWebCrypto));
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
