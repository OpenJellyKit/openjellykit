import { createCipheriv, pbkdf2Sync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { encryptBytes, messages as engine } from '@/engines/password-encryption';
import { MAX_PLAIN_BYTES, decryptText, encryptText, transform } from './logic';
import meta from './meta';
import { s } from './strings';

const FAST = { iterations: 1_000 };

/** A text envelope built with node:crypto alone, following the documented layout. */
function nodeTextEnvelope(password: string, message: string): string {
  const salt = Buffer.alloc(16, 7);
  const prefix = Buffer.alloc(8, 9);
  const key = pbkdf2Sync(password, salt, 1000, 32, 'sha256');
  const header = Buffer.alloc(38);
  header.set([0x89, 0x45, 0x4e, 0x43], 0);
  header[4] = 1;
  header[5] = 1;
  header.writeUInt32BE(1000, 6);
  header.set(salt, 10);
  header.writeUInt32BE(1 << 20, 26);
  header.set(prefix, 30);
  const record = (index: number, plain: Buffer, last: boolean) => {
    const iv = Buffer.concat([prefix, Buffer.alloc(4)]);
    iv.writeUInt32BE(index, 8);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(Buffer.concat([header, Buffer.from([last ? 1 : 0])]));
    const body = Buffer.concat([cipher.update(plain), cipher.final(), cipher.getAuthTag()]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(body.length);
    return Buffer.concat([length, body]);
  };
  return Buffer.concat([
    header,
    record(0, Buffer.from('{"kind":"text"}'), false),
    record(1, Buffer.from(message, 'utf8'), true),
  ]).toString('base64');
}

describe('encryptText / decryptText', () => {
  it('decrypts text encrypted by an independent implementation', async () => {
    const block = nodeTextEnvelope('hunter2', 'Tschüß, 世界! 👋🏽');
    expect(await decryptText(block, 'hunter2')).toBe('Tschüß, 世界! 👋🏽');
  });

  it('round-trips Unicode, whitespace, empty text and a byte order mark', async () => {
    for (const message of ['', ' ', '\n\n', 'Ⅻ 𝄞 🧑‍🚀', '﻿starts with a BOM', 'a\r\nb']) {
      const block = await encryptText(message, 'pässwörd', FAST);
      expect(await decryptText(block, 'pässwörd', FAST)).toBe(message);
    }
  });

  it('produces one line of standard Base64 that begins with the format marker', async () => {
    const block = await encryptText('hello', 'pw', FAST);
    expect(block).toMatch(/^iUVOQw[A-Za-z0-9+/]+=*$/);
    // header 38 + meta record (4 + 15 + 16) + content record (4 + 5 + 16) = 98 bytes
    expect(Buffer.from(block, 'base64')).toHaveLength(98);
  });

  it('accepts a block broken over lines or padded with spaces', async () => {
    const block = await encryptText('wrapped', 'pw', FAST);
    const wrapped = `  ${block.replace(/(.{20})/g, '$1\n')}  \n`;
    expect(await decryptText(wrapped, 'pw')).toBe('wrapped');
  });

  it('encrypts up to the limit and refuses more', async () => {
    const atLimit = 'é'.repeat(MAX_PLAIN_BYTES / 2);
    const block = await encryptText(atLimit, 'pw', FAST);
    expect((await decryptText(block, 'pw')).length).toBe(MAX_PLAIN_BYTES / 2);
    await expect(encryptText(`${atLimit}x`, 'pw', FAST)).rejects.toThrow(s.tooLong('3 MB'));
  });

  it('makes a block from the largest message that the decrypt box still accepts', async () => {
    const block = await encryptText('a'.repeat(MAX_PLAIN_BYTES), 'pw', FAST);
    expect(block.length).toBeLessThanOrEqual(meta.limits?.maxTextBytes ?? 0);
  });

  it('says when the password is wrong or missing', async () => {
    const block = await encryptText('secret', 'right', FAST);
    await expect(decryptText(block, 'wrong')).rejects.toThrow(engine.wrongPassword);
    await expect(decryptText(block, '')).rejects.toThrow(engine.noPassword);
    await expect(encryptText('secret', '', FAST)).rejects.toThrow(engine.noPassword);
  });

  it('explains input that is not encrypted text', async () => {
    await expect(decryptText('Just a normal sentence.', 'pw')).rejects.toMatchObject({
      message: s.notCiphertext,
      detail: s.notCiphertextDetail,
    });
    await expect(decryptText('aGVsbG8gd29ybGQ=', 'pw')).rejects.toThrow(s.notCiphertext);
  });

  it('notices a changed character', async () => {
    const block = await encryptText('pay 100 to Alice', 'pw', FAST);
    const index = block.length - 10;
    const changed =
      block.slice(0, index) + (block[index] === 'A' ? 'B' : 'A') + block.slice(index + 1);
    await expect(decryptText(changed, 'pw')).rejects.toThrow(engine.damaged);
  });

  it('points to the file tool for an encrypted file', async () => {
    const envelope = await encryptBytes(
      new Uint8Array([1, 2]),
      'pw',
      { kind: 'file', name: 'photo.jpg', type: 'image/jpeg' },
      FAST,
    );
    const block = Buffer.from(envelope).toString('base64');
    await expect(decryptText(block, 'pw')).rejects.toThrow(s.holdsAFile('photo.jpg'));
  });

  it('refuses decrypted bytes that are not UTF-8', async () => {
    const envelope = await encryptBytes(
      new Uint8Array([0xff, 0xfe, 0x00]),
      'pw',
      { kind: 'text' },
      FAST,
    );
    await expect(decryptText(Buffer.from(envelope).toString('base64'), 'pw')).rejects.toThrow(
      s.notUtf8,
    );
  });
});

describe('transform', () => {
  it('encrypts, then decrypts with the direction switched', async () => {
    const encrypted = await transform('note', { direction: 'encrypt', password: 'pw' }, FAST);
    expect(encrypted.notice.text).toBe(s.encrypted(`${encrypted.output.length} B`));
    const decrypted = await transform(encrypted.output, { direction: 'decrypt', password: 'pw' });
    expect(decrypted).toEqual({ output: 'note', notice: { tone: 'ok', text: s.decrypted } });
  });

  it('encrypts the sample', async () => {
    const result = await transform(s.sample, { direction: 'encrypt', password: 'sample' }, FAST);
    expect(await decryptText(result.output, 'sample')).toBe(s.sample);
  });
});
