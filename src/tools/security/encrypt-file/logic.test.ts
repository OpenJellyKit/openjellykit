import { createCipheriv, pbkdf2Sync } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { encryptBytes, messages as engine } from '@/engines/password-encryption';
import {
  ENCRYPTED_TYPE,
  MAX_TEXT_BLOCK_BYTES,
  convert,
  createBlobCollector,
  decryptFile,
  encryptFile,
  encryptedName,
  safeName,
  safeType,
  type NamedBlob,
} from './logic';
import { s } from './strings';

const FAST = { iterations: 1_000 };

function named(content: (BlobPart | Uint8Array)[], name: string, type = ''): NamedBlob {
  // Node's Buffer is typed over any ArrayBuffer; Blob accepts it all the same.
  return Object.assign(new Blob(content as BlobPart[], { type }), { name });
}

async function bytesOf(blob: Blob): Promise<Buffer> {
  return Buffer.from(await blob.arrayBuffer());
}

/** A .enc file written with node:crypto alone, from the documented layout. */
function nodeEncFile(password: string, meta: object, content: Buffer): Buffer {
  const salt = Buffer.alloc(16, 3);
  const prefix = Buffer.alloc(8, 5);
  const key = pbkdf2Sync(password, salt, 1000, 32, 'sha256');
  const header = Buffer.alloc(38);
  header.set([0x89, 0x45, 0x4e, 0x43], 0);
  header[4] = 1;
  header[5] = 1;
  header.writeUInt32BE(1000, 6);
  header.set(salt, 10);
  header.writeUInt32BE(1024, 26);
  header.set(prefix, 30);
  const out: Buffer[] = [header];
  const seal = (index: number, plain: Buffer, last: boolean) => {
    const iv = Buffer.concat([prefix, Buffer.alloc(4)]);
    iv.writeUInt32BE(index, 8);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(Buffer.concat([header, Buffer.from([last ? 1 : 0])]));
    const body = Buffer.concat([cipher.update(plain), cipher.final(), cipher.getAuthTag()]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(body.length);
    out.push(length, body);
  };
  seal(0, Buffer.from(JSON.stringify(meta)), false);
  let offset = 0;
  let index = 1;
  do {
    const piece = content.subarray(offset, offset + 1024);
    offset += piece.length;
    seal(index, piece, offset >= content.length);
    index += 1;
  } while (offset < content.length);
  return Buffer.concat(out);
}

describe('encryptFile / decryptFile', () => {
  it('restores a file written by an independent implementation, name and type included', async () => {
    const content = Buffer.from(Array.from({ length: 3000 }, (_, i) => (i * 13) & 0xff));
    const enc = nodeEncFile(
      's3cret',
      { kind: 'file', name: 'scan 2026.pdf', type: 'application/pdf' },
      content,
    );
    const result = await decryptFile(named([enc], 'scan 2026.pdf.enc'), 's3cret');
    expect(result.name).toBe('scan 2026.pdf');
    expect(result.blob.type).toBe('application/pdf');
    expect(Buffer.compare(await bytesOf(result.blob), content)).toBe(0);
  });

  it('round-trips files of many sizes, including empty and Unicode names', async () => {
    for (const [size, name] of [
      [0, 'empty.txt'],
      [1, 'one byte'],
      [1024 * 1024, 'exactly one chunk.bin'],
      [1024 * 1024 + 1, 'Ünïcødé 写真 📷.jpg'],
    ] as const) {
      const content = new Uint8Array(size).map((_, i) => i % 251);
      const encrypted = await encryptFile(named([content], name, 'image/jpeg'), 'pw', FAST);
      expect(encrypted.name).toBe(`${name}.enc`);
      expect(encrypted.blob.type).toBe(ENCRYPTED_TYPE);
      const restored = await decryptFile(named([encrypted.blob], encrypted.name), 'pw');
      expect(restored.name).toBe(name);
      expect(restored.blob.type).toBe('image/jpeg');
      expect(Buffer.compare(await bytesOf(restored.blob), Buffer.from(content))).toBe(0);
    }
  });

  it('reports progress and can be cancelled', async () => {
    const content = new Uint8Array(3 * 1024 * 1024);
    const seen: number[] = [];
    await encryptFile(named([content], 'a.bin'), 'pw', {
      ...FAST,
      onProgress: (f) => seen.push(f),
    });
    expect(seen).toEqual([1 / 3, 2 / 3, 1]);
    const controller = new AbortController();
    controller.abort();
    await expect(
      encryptFile(named([content], 'a.bin'), 'pw', { ...FAST, signal: controller.signal }),
    ).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('says the password is wrong, or missing', async () => {
    const encrypted = await encryptFile(named(['top secret'], 'plan.txt'), 'right', FAST);
    await expect(decryptFile(named([encrypted.blob], 'plan.txt.enc'), 'wrong')).rejects.toThrow(
      engine.wrongPassword,
    );
    await expect(encryptFile(named(['x'], 'x.txt'), '', FAST)).rejects.toThrow(engine.noPassword);
  });

  it('recognises a file it did not encrypt', async () => {
    await expect(decryptFile(named(['%PDF-1.7 not encrypted'], 'doc.pdf'), 'pw')).rejects.toThrow(
      engine.notEncrypted,
    );
    await expect(decryptFile(named([], 'empty.enc'), 'pw')).rejects.toThrow(engine.notEncrypted);
  });

  it('detects a damaged or shortened file', async () => {
    const content = new Uint8Array(5000);
    const encrypted = await bytesOf(
      (await encryptFile(named([content], 'a.bin'), 'pw', FAST)).blob,
    );
    const damaged = Buffer.from(encrypted);
    damaged[damaged.length - 100] = (damaged[damaged.length - 100] ?? 0) ^ 0x80;
    await expect(decryptFile(named([damaged], 'a.bin.enc'), 'pw')).rejects.toThrow(engine.damaged);
    await expect(
      decryptFile(named([encrypted.subarray(0, encrypted.length - 1)], 'a.bin.enc'), 'pw'),
    ).rejects.toThrow(engine.truncated);
  });

  it('also opens a text file that holds an encrypted text block', async () => {
    const envelope = await encryptBytes(
      new TextEncoder().encode('hola ¿qué tal?'),
      'pw',
      { kind: 'text' },
      FAST,
    );
    const block = `${Buffer.from(envelope).toString('base64')}\n`;
    const result = await decryptFile(named([block], 'message.txt'), 'pw');
    expect(result.name).toBe(s.decryptedText);
    expect(await result.blob.text()).toBe('hola ¿qué tal?');
  });

  it('does not read a large text file as a block', async () => {
    const big = named([new Uint8Array(MAX_TEXT_BLOCK_BYTES + 1).fill(0x41)], 'big.txt');
    await expect(decryptFile(big, 'pw')).rejects.toThrow(engine.notEncrypted);
  });

  it('treats the stored name and type as untrusted', async () => {
    const enc = nodeEncFile(
      'pw',
      { kind: 'file', name: '../../etc/passwd', type: 'text/html' },
      Buffer.from('<script>alert(1)</script>'),
    );
    const result = await decryptFile(named([enc], 'x.enc'), 'pw');
    expect(result.name).toBe('passwd');
    expect(result.blob.type).toBe('application/octet-stream');
    const blank = nodeEncFile('pw', { kind: 'file', name: '..', type: '' }, Buffer.from('x'));
    expect((await decryptFile(named([blank], 'holiday.zip.enc'), 'pw')).name).toBe('holiday.zip');
  });
});

describe('helpers', () => {
  it('names encrypted copies', () => {
    expect(encryptedName('a.pdf')).toBe('a.pdf.enc');
    expect(encryptedName('')).toBe(`${s.decryptedName}.enc`);
  });

  it('cleans stored names', () => {
    expect(safeName('C:\\Users\\me\\report.docx', 'f')).toBe('report.docx');
    expect(safeName('a\u0000b<c>.txt', 'f')).toBe('a_b_c_.txt');
    expect(safeName('   ', 'fallback')).toBe('fallback');
    expect(safeName('...', 'fallback')).toBe('fallback');
    expect(safeName('x'.repeat(500), 'f')).toHaveLength(200);
    // A right-to-left override would show "invoice‮fdp.exe" as "invoiceexe.pdf".
    expect(safeName('invoice‮fdp.exe', 'f')).toBe('invoicefdp.exe');
    expect(safeName('a⁧b‏c⁩.txt', 'f')).toBe('abc.txt');
  });

  it('keeps only safe types', () => {
    expect(safeType('image/png', 'a.png')).toBe('image/png');
    expect(safeType('', 'a.png')).toBe('image/png');
    expect(safeType('image/svg+xml', 'a.svg')).toBe('application/octet-stream');
    expect(safeType('application/xhtml+xml', 'a')).toBe('application/octet-stream');
    expect(safeType('text/javascript', 'a.js')).toBe('application/octet-stream');
    expect(safeType('not a type', 'a')).toBe('application/octet-stream');
  });

  it('collects parts into one Blob in batches', async () => {
    const collector = createBlobCollector('application/x-test', 4);
    for (const part of [[1, 2], [3], [4, 5, 6], [7]]) collector.add(Uint8Array.from(part));
    const blob = collector.finish();
    expect(blob.type).toBe('application/x-test');
    expect([...(await bytesOf(blob))]).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
});

describe('convert', () => {
  it('follows the direction option', async () => {
    const encrypted = await convert(
      named(['abc'], 'a.txt', 'text/plain'),
      {
        direction: 'encrypt',
        password: 'pw',
      },
      FAST,
    );
    const decrypted = await convert(named([encrypted.blob], encrypted.name), {
      direction: 'decrypt',
      password: 'pw',
    });
    expect(decrypted.name).toBe('a.txt');
    expect(await decrypted.blob.text()).toBe('abc');
  });
});
