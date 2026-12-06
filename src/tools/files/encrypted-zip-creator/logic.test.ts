import { createCipheriv, createHmac, pbkdf2Sync, randomBytes } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';
import {
  BlobReader,
  TextWriter,
  Uint8ArrayWriter,
  ZipReader,
} from '@zip.js/zip.js/index-native.js';
import { describe, expect, it, vi } from 'vitest';

// docs/DEPENDENCIES.md gives one import form for zip.js; the tool must load that one.
const documented = vi.hoisted(() => ({ loads: 0 }));
vi.mock('@zip.js/zip.js', async (importOriginal) => {
  documented.loads += 1;
  return importOriginal();
});
import { ToolError } from '@/lib/errors';
import {
  INNER_NAME,
  MIN_PASSWORD_CHARS,
  archiveFileName,
  buildEncryptedZip,
  checkPassword,
  entryNames,
  levelFor,
  type BuildOptions,
  type EntryInput,
} from './logic';
import { s } from './strings';

const PASSWORD = 'correct horse battery';
const options = (extra: Partial<BuildOptions> = {}): BuildOptions => ({
  password: PASSWORD,
  hideNames: false,
  compression: 'normal',
  ...extra,
});
const entry = (name: string, content: string | Uint8Array<ArrayBuffer>): EntryInput => ({
  name,
  blob: new Blob([content]),
});

async function messageOf(run: () => unknown): Promise<string> {
  try {
    await run();
  } catch (error) {
    expect(error).toBeInstanceOf(ToolError);
    return (error as Error).message;
  }
  throw new Error('expected a ToolError');
}

/** Reads the archive back with zip.js: names, flags and, with a password, contents. */
async function readBack(blob: Blob, password?: string) {
  const reader = new ZipReader(new BlobReader(blob));
  const entries = await reader.getEntries();
  const out = [];
  for (const item of entries) {
    out.push({
      name: item.filename,
      encrypted: item.encrypted,
      bytes:
        password && !item.directory
          ? await item.getData(new Uint8ArrayWriter(), { password })
          : null,
    });
  }
  await reader.close();
  return out;
}

type Raw = { name: string; method: number; strength: number; actualMethod: number; data: Buffer };

/**
 * A second, independent reader of AES ZIP archives, written from the
 * published AE-x layout with node:crypto: it walks the central directory,
 * derives the keys with PBKDF2-HMAC-SHA1, checks the password verifier and
 * the HMAC, decrypts AES-CTR with its little-endian counter, and inflates.
 */
function openWithNode(
  archive: Buffer,
  password: string,
): { name: string; content: Buffer; raw: Raw }[] {
  let eocd = archive.length - 22;
  while (eocd >= 0 && archive.readUInt32LE(eocd) !== 0x06054b50) eocd -= 1;
  const count = archive.readUInt16LE(eocd + 10);
  let at = archive.readUInt32LE(eocd + 16);
  const results = [];
  for (let index = 0; index < count; index += 1) {
    expect(archive.readUInt32LE(at)).toBe(0x02014b50);
    const flags = archive.readUInt16LE(at + 8);
    const method = archive.readUInt16LE(at + 10);
    const compressed = archive.readUInt32LE(at + 20);
    const nameLength = archive.readUInt16LE(at + 28);
    const extraLength = archive.readUInt16LE(at + 30);
    const commentLength = archive.readUInt16LE(at + 32);
    const local = archive.readUInt32LE(at + 42);
    const name = archive.subarray(at + 46, at + 46 + nameLength).toString('utf8');
    // Names beyond ASCII are flagged as UTF-8, so every archive program reads them alike.
    if (/[^\x20-\x7e]/.test(name)) expect(flags & 0x0800).toBe(0x0800);
    expect(flags & 1).toBe(1); // encrypted
    const extra = archive.subarray(at + 46 + nameLength, at + 46 + nameLength + extraLength);
    let strength = 0;
    let actualMethod = -1;
    for (let offset = 0; offset + 4 <= extra.length;) {
      const id = extra.readUInt16LE(offset);
      const size = extra.readUInt16LE(offset + 2);
      if (id === 0x9901) {
        expect(extra.subarray(offset + 6, offset + 8).toString('latin1')).toBe('AE');
        strength = extra.readUInt8(offset + 8);
        actualMethod = extra.readUInt16LE(offset + 9);
      }
      offset += 4 + size;
    }
    at += 46 + nameLength + extraLength + commentLength;

    const start = local + 30 + archive.readUInt16LE(local + 26) + archive.readUInt16LE(local + 28);
    const data = archive.subarray(start, start + compressed);
    const salt = data.subarray(0, 16);
    const verifier = data.subarray(16, 18);
    const cipher = data.subarray(18, data.length - 10);
    const mac = data.subarray(data.length - 10);
    const keys = pbkdf2Sync(password, salt, 1000, 66, 'sha1');
    if (!keys.subarray(64, 66).equals(verifier)) throw new Error('wrong password');
    const hmac = createHmac('sha1', keys.subarray(32, 64)).update(cipher).digest();
    expect(hmac.subarray(0, 10).equals(mac)).toBe(true);
    const ecb = createCipheriv('aes-256-ecb', keys.subarray(0, 32), null).setAutoPadding(false);
    const plain = Buffer.alloc(cipher.length);
    for (let block = 0; block * 16 < cipher.length; block += 1) {
      const counter = Buffer.alloc(16);
      counter.writeUInt32LE(block + 1, 0);
      const stream = ecb.update(counter);
      for (let i = 0; i < 16 && block * 16 + i < cipher.length; i += 1) {
        plain[block * 16 + i] = (cipher[block * 16 + i] ?? 0) ^ (stream[i] ?? 0);
      }
    }
    const content = actualMethod === 8 ? inflateRawSync(plain) : plain;
    results.push({ name, content, raw: { name, method, strength, actualMethod, data } });
  }
  return results;
}

describe('checkPassword', () => {
  it('asks for a password and refuses a short one', async () => {
    expect(await messageOf(() => checkPassword(''))).toBe(s.passwordMissing);
    expect(await messageOf(() => checkPassword('1234567'))).toBe(
      s.passwordTooShort(MIN_PASSWORD_CHARS),
    );
  });

  it('counts characters, not code units', async () => {
    // Seven emoji are fourteen UTF-16 code units but only seven characters.
    expect(await messageOf(() => checkPassword('🔑🔑🔑🔑🔑🔑🔑'))).toBe(s.passwordTooShort(8));
    expect(() => checkPassword('🔑🔑🔑🔑🔑🔑🔑🔑')).not.toThrow();
    expect(() => checkPassword('12345678')).not.toThrow();
  });
});

describe('archiveFileName', () => {
  it.each([
    ['protected', 'protected.zip'],
    ['Tax papers 2025.zip', 'Tax papers 2025.zip'],
    ['  spaced  ', 'spaced.zip'],
    ['a/b\\c:d', 'a-b-c-d.zip'],
    ['', 'protected.zip'],
    ['...', 'protected.zip'],
    ['Résumé 東京', 'Résumé 東京.zip'],
    ['evil\u0000name', 'evil-name.zip'],
  ])('%j becomes %j', (input, output) => expect(archiveFileName(input)).toBe(output));
});

describe('entryNames', () => {
  it('numbers duplicate names instead of overwriting', () => {
    expect(entryNames(['a.txt', 'a.txt', 'A.TXT', 'b.txt'])).toEqual([
      'a.txt',
      'a (2).txt',
      'A (3).txt',
      'b.txt',
    ]);
  });

  it('keeps every name inside the folder it extracts to', () => {
    expect(entryNames(['../../etc/passwd', '..', '', '__proto__'])).toEqual([
      '.._.._etc_passwd',
      '_',
      'file',
      '__proto__',
    ]);
  });
});

describe('entryNames: control characters', () => {
  it('replaces line breaks, tabs and other control characters', () => {
    expect(entryNames(['a\nb.txt', 'tab\there', 'del\u007f', 'c\u0085d', 'ok.txt'])).toEqual([
      'a_b.txt',
      'tab_here',
      'del_',
      'c_d',
      'ok.txt',
    ]);
  });
});

describe('levelFor', () => {
  it('stores formats that are compressed already and deflates the rest', () => {
    expect(levelFor('photo.JPG', 'normal')).toBe(0);
    expect(levelFor('movie.mp4', 'normal')).toBe(0);
    expect(levelFor('notes.txt', 'normal')).toBe(6);
    expect(levelFor('no-extension', 'normal')).toBe(6);
    expect(levelFor('notes.txt', 'store')).toBe(0);
  });
});

describe('buildEncryptedZip', () => {
  const files = [
    entry('report.txt', 'Quarterly figures. '.repeat(200)),
    entry('Résumé 東京 🌍.txt', 'unicode name'),
    entry('empty.dat', ''),
    entry('report.txt', 'a second file with the same name'),
    entry('random.bin', new Uint8Array(randomBytes(70_000))),
  ];

  it('round-trips through zip.js with the right password', async () => {
    const archive = await buildEncryptedZip(files, options());
    const back = await readBack(archive, PASSWORD);
    expect(back.map((item) => item.name)).toEqual([
      'report.txt',
      'Résumé 東京 🌍.txt',
      'empty.dat',
      'report (2).txt',
      'random.bin',
    ]);
    expect(back.every((item) => item.encrypted)).toBe(true);
    for (const [index, item] of back.entries()) {
      const original = new Uint8Array(await files[index]!.blob.arrayBuffer());
      expect(Buffer.from(item.bytes ?? []).equals(Buffer.from(original))).toBe(true);
    }
  });

  it('refuses the wrong password and no password', async () => {
    const archive = await buildEncryptedZip(files.slice(0, 1), options());
    const reader = new ZipReader(new BlobReader(archive));
    const [first] = await reader.getEntries();
    if (!first || first.directory) throw new Error('expected a file entry');
    await expect(
      first.getData(new TextWriter(), { password: 'wrong horse battery' }),
    ).rejects.toThrow(/password/i);
    await expect(first.getData(new TextWriter())).rejects.toThrow(/encrypted/i);
    await reader.close();
  });

  it('writes standard AES-256 entries that an independent reader decrypts', async () => {
    const archive = Buffer.from(await (await buildEncryptedZip(files, options())).arrayBuffer());
    const opened = openWithNode(archive, PASSWORD);
    expect(opened).toHaveLength(5);
    for (const [index, item] of opened.entries()) {
      expect(item.raw.method).toBe(99); // the AES marker method
      expect(item.raw.strength).toBe(3); // 3 = AES-256
      const original = Buffer.from(await files[index]!.blob.arrayBuffer());
      expect(item.content.equals(original)).toBe(true);
    }
    // Repetitive text is deflated before it is encrypted.
    expect(opened[0]?.raw.actualMethod).toBe(8);
    expect(() => openWithNode(archive, 'not the password')).toThrow('wrong password');
  });

  it('does not leave the content readable in the archive', async () => {
    const secret = 'SECRET-PAYLOAD-0123456789';
    const archive = Buffer.from(
      await (
        await buildEncryptedZip(
          [entry('plain.txt', secret.repeat(5))],
          options({ compression: 'store' }),
        )
      ).arrayBuffer(),
    );
    expect(archive.includes(Buffer.from(secret))).toBe(false);
    // Without hiding, the name itself stays visible: the copy says so.
    expect(archive.includes(Buffer.from('plain.txt'))).toBe(true);
  });

  it('hides the names inside one encrypted inner archive', async () => {
    const archive = await buildEncryptedZip(files, options({ hideNames: true }));
    const bytes = Buffer.from(await archive.arrayBuffer());
    expect(bytes.includes(Buffer.from('report.txt'))).toBe(false);
    expect(bytes.includes(Buffer.from('Résumé'))).toBe(false);
    const outer = await readBack(archive, PASSWORD);
    expect(outer.map((item) => [item.name, item.encrypted])).toEqual([[INNER_NAME, true]]);
    const inner = await readBack(new Blob([outer[0]!.bytes!]));
    expect(inner.map((item) => [item.name, item.encrypted])).toEqual([
      ['report.txt', false],
      ['Résumé 東京 🌍.txt', false],
      ['empty.dat', false],
      ['report (2).txt', false],
      ['random.bin', false],
    ]);
  });

  it('stores everything when asked, and still encrypts', async () => {
    const archive = Buffer.from(
      await (
        await buildEncryptedZip(files.slice(0, 1), options({ compression: 'store' }))
      ).arrayBuffer(),
    );
    const [opened] = openWithNode(archive, PASSWORD);
    expect(opened?.raw.actualMethod).toBe(0);
    expect(opened?.content.toString()).toBe('Quarterly figures. '.repeat(200));
  });

  it('accepts a non-ASCII password and opens with the same one', async () => {
    const password = 'pässwörd 東京 🔑';
    const archive = await buildEncryptedZip([entry('a.txt', 'x')], options({ password }));
    const [item] = await readBack(archive, password);
    expect(Buffer.from(item!.bytes!).toString()).toBe('x');
    expect(
      openWithNode(Buffer.from(await archive.arrayBuffer()), password)[0]?.content.toString(),
    ).toBe('x');
  });

  it('reports progress that ends at one', async () => {
    const seen: number[] = [];
    await buildEncryptedZip(files, options({ hideNames: true }), (fraction) => {
      seen.push(fraction);
    });
    expect(seen.at(-1)).toBe(1);
    expect(
      seen.every((value, index) => index === 0 || value >= (seen[index - 1] ?? 0) - 1e-9),
    ).toBe(true);
    expect(Math.max(...seen)).toBeLessThanOrEqual(1);
  });

  it('refuses a short password before doing any work', async () => {
    expect(await messageOf(() => buildEncryptedZip(files, options({ password: 'short' })))).toBe(
      s.passwordTooShort(8),
    );
  });

  it('stops when cancelled', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(
      buildEncryptedZip(files, options(), undefined, controller.signal),
    ).rejects.toThrow();
  });
});

describe('review: round trips, raw bytes and scale', () => {
  /** Every local and central header of the archive: method, AES strength and name. */
  function headers(archive: Buffer) {
    const found: { kind: 'local' | 'central'; method: number; strength: number }[] = [];
    const strengthIn = (extra: Buffer) => {
      for (let offset = 0; offset + 4 <= extra.length;) {
        const id = extra.readUInt16LE(offset);
        const size = extra.readUInt16LE(offset + 2);
        if (id === 0x9901) return extra.readUInt8(offset + 8);
        offset += 4 + size;
      }
      return 0;
    };
    let eocd = archive.length - 22;
    while (eocd >= 0 && archive.readUInt32LE(eocd) !== 0x06054b50) eocd -= 1;
    const count = archive.readUInt16LE(eocd + 10);
    let at = archive.readUInt32LE(eocd + 16);
    for (let index = 0; index < count; index += 1) {
      const nameLength = archive.readUInt16LE(at + 28);
      const extraLength = archive.readUInt16LE(at + 30);
      const local = archive.readUInt32LE(at + 42);
      found.push({
        kind: 'central',
        method: archive.readUInt16LE(at + 10),
        strength: strengthIn(
          archive.subarray(at + 46 + nameLength, at + 46 + nameLength + extraLength),
        ),
      });
      const localName = archive.readUInt16LE(local + 26);
      const localExtra = archive.readUInt16LE(local + 28);
      expect(archive.readUInt32LE(local)).toBe(0x04034b50);
      found.push({
        kind: 'local',
        method: archive.readUInt16LE(local + 8),
        strength: strengthIn(
          archive.subarray(local + 30 + localName, local + 30 + localName + localExtra),
        ),
      });
      at += 46 + nameLength + extraLength + archive.readUInt16LE(at + 32);
    }
    return { count, found };
  }

  it('marks every local and central header as AES-256, in both modes and with no compression', async () => {
    const files = [
      entry('a.txt', 'text '.repeat(500)),
      entry('empty', ''),
      entry('photo.jpg', new Uint8Array(randomBytes(3000))),
    ];
    for (const extra of [{}, { hideNames: true }, { compression: 'store' as const }]) {
      const archive = Buffer.from(
        await (await buildEncryptedZip(files, options(extra))).arrayBuffer(),
      );
      const { count, found } = headers(archive);
      expect(count).toBe('hideNames' in extra ? 1 : files.length);
      expect(found).toHaveLength(count * 2);
      for (const header of found) expect(header).toMatchObject({ method: 99, strength: 3 });
    }
  });

  it('keeps dates, empty files and a megabyte of zeros', async () => {
    const when = Date.UTC(2024, 1, 29, 13, 45, 30);
    const zeros = new Uint8Array(1024 * 1024);
    const files: EntryInput[] = [
      { name: 'zeros.bin', blob: new Blob([zeros]), lastModified: when },
      { name: 'empty.txt', blob: new Blob([]), lastModified: when },
    ];
    const archive = await buildEncryptedZip(files, options());
    // A megabyte of zeros deflates to almost nothing before it is encrypted.
    expect(archive.size).toBeLessThan(10_000);
    const reader = new ZipReader(new BlobReader(archive));
    const entries = await reader.getEntries();
    for (const item of entries) {
      expect(item.lastModDate.getTime()).toBe(when);
      if (item.directory) throw new Error('unexpected folder');
      const bytes = await item.getData(new Uint8ArrayWriter(), { password: PASSWORD });
      expect(bytes.length).toBe(item.filename === 'zeros.bin' ? zeros.length : 0);
      expect(bytes.every((byte) => byte === 0)).toBe(true);
    }
    await reader.close();
  });

  it('round-trips 5,000 small files with numbered duplicates', async () => {
    const files = Array.from({ length: 5000 }, (_, index) =>
      entry(index % 2 ? `note ${index}.txt` : 'same.txt', `file ${index}`),
    );
    const archive = await buildEncryptedZip(files, options({ compression: 'store' }));
    const back = await readBack(archive, PASSWORD);
    expect(back).toHaveLength(5000);
    expect(new Set(back.map((item) => item.name)).size).toBe(5000);
    expect(back.every((item) => item.encrypted)).toBe(true);
    back.forEach((item, index) =>
      expect(Buffer.from(item.bytes ?? []).toString()).toBe(`file ${index}`),
    );
  }, 120_000);

  it('hides names, sizes and dates of the files when asked: only one entry is readable', async () => {
    const when = Date.UTC(2001, 0, 2, 3, 4, 6);
    const files: EntryInput[] = [
      { name: 'very-secret-name.pdf', blob: new Blob(['x'.repeat(12_345)]), lastModified: when },
    ];
    const archive = await buildEncryptedZip(files, options({ hideNames: true }));
    const reader = new ZipReader(new BlobReader(archive));
    const entries = await reader.getEntries();
    expect(entries.map((item) => item.filename)).toEqual([INNER_NAME]);
    expect(entries[0]?.uncompressedSize).not.toBe(12_345);
    expect(entries[0]?.lastModDate.getTime()).not.toBe(when);
    await reader.close();
  });
});

describe('copy', () => {
  it('names no program, system or product, and says what each mode leaves visible', async () => {
    const { default: meta } = await import('./meta');
    const shipped = JSON.stringify({ meta, strings: s });
    expect(shipped).not.toMatch(/windows|mac ?os|explorer|linux|android|ios\b|secure ?zip/i);
    const visible = meta.faq?.find((item) => /see without the password/.test(item.q))?.a ?? '';
    expect(visible).toMatch(/name, size and date/);
    expect(visible).toMatch(/when the archive was made/);
  });
});

describe('loading zip.js', () => {
  it('uses the import form docs/DEPENDENCIES.md documents', async () => {
    await buildEncryptedZip([entry('a.txt', 'x')], options());
    expect(documented.loads).toBe(1);
  });
});
