import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { formatBytes } from '@/lib/format';
import { MAX_DEPTH, decodeBencode } from './bencode';
import { MAX_LISTED_FILES, inspectTorrent, magnetLink, parseTorrent } from './logic';
import { s } from './strings';

type Plain = number | string | Uint8Array | Plain[] | { [key: string]: Plain };

const enc = new TextEncoder();

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** An independent encoder, so the tests do not trust the decoder to check itself. */
function bencode(value: Plain): Uint8Array {
  if (typeof value === 'number') return enc.encode(`i${value}e`);
  if (typeof value === 'string') {
    const bytes = enc.encode(value);
    return concat([enc.encode(`${bytes.length}:`), bytes]);
  }
  if (value instanceof Uint8Array) return concat([enc.encode(`${value.length}:`), value]);
  if (Array.isArray(value))
    return concat([enc.encode('l'), ...value.map(bencode), enc.encode('e')]);
  const keys = Object.keys(value).sort();
  return concat([
    enc.encode('d'),
    ...keys.flatMap((key) => [bencode(key), bencode(value[key] as Plain)]),
    enc.encode('e'),
  ]);
}

const sha1 = (bytes: Uint8Array) => createHash('sha1').update(bytes).digest('hex');
const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

const options = { trackers: true };

async function rejects(bytes: Uint8Array, message: string) {
  const error = await parseTorrent(bytes).catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(ToolError);
  expect((error as ToolError).message).toBe(message);
}

describe('decodeBencode', () => {
  it('reads every type and keeps the span of a dictionary', () => {
    const bytes = enc.encode('d1:ai-42e1:bl3:xyzi0eee');
    const value = decodeBencode(bytes);
    expect(value.kind).toBe('dict');
    if (value.kind !== 'dict') return;
    expect(value.start).toBe(0);
    expect(value.end).toBe(bytes.length);
    expect(value.entries.get('a')).toEqual({ kind: 'int', value: -42 });
    const b = value.entries.get('b');
    expect(b?.kind === 'list' && b.items.length).toBe(2);
  });

  it('keeps a key named __proto__ as data', () => {
    const value = decodeBencode(enc.encode('d9:__proto__i1ee'));
    expect(value.kind === 'dict' && value.entries.get('__proto__')).toEqual({
      kind: 'int',
      value: 1,
    });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('rejects truncated and malformed input with the position', () => {
    for (const text of ['d1:a', 'i12', '5:abc', 'x', 'l', 'die1:ae', 'i1x2e']) {
      expect(() => decodeBencode(enc.encode(text))).toThrow(s.notBencode);
    }
    try {
      decodeBencode(enc.encode('d1:a'));
    } catch (error) {
      expect((error as ToolError).detail).toBe(s.atByte(4));
    }
  });

  it('rejects empty input, oversized numbers and hostile nesting', () => {
    expect(() => decodeBencode(new Uint8Array())).toThrow(s.emptyFile);
    expect(() => decodeBencode(enc.encode('i99999999999999999999e'))).toThrow(s.numberTooLarge);
    const deep = enc.encode('l'.repeat(MAX_DEPTH + 5) + 'e'.repeat(MAX_DEPTH + 5));
    expect(() => decodeBencode(deep)).toThrow(s.tooDeep);
    const fine = enc.encode('l'.repeat(50) + 'e'.repeat(50));
    expect(decodeBencode(fine).kind).toBe('list');
  });
});

describe('parseTorrent', () => {
  const pieces = new Uint8Array(40).fill(7);
  const singleInfo = { length: 30000, name: 'notes.txt', 'piece length': 16384, pieces };

  it('computes the v1 info hash from the exact info bytes', async () => {
    const torrent = bencode({
      announce: 'udp://tracker.example:1337/announce',
      'created by': 'test',
      'creation date': 1700000000,
      info: singleInfo,
    });
    const parsed = await parseTorrent(torrent);
    expect(parsed.infoHashV1).toBe(sha1(bencode(singleInfo)));
    expect(parsed.infoHashV2).toBeNull();
    expect(parsed.version).toBe('v1');
    expect(parsed.name).toBe('notes.txt');
    expect(parsed.files).toEqual([{ path: 'notes.txt', size: 30000, padding: false }]);
    expect(parsed.pieceCount).toBe(2);
    expect(parsed.trackers).toEqual([['udp://tracker.example:1337/announce']]);
    expect(parsed.createdBy).toBe('test');
    expect(parsed.creationDate).toBe(1700000000);
  });

  it('hashes the stored bytes even when keys are out of order', async () => {
    // Re-encoding would sort the keys and change the hash; the stored order must be used.
    const info = enc.encode('d4:name1:a6:lengthi5e12:piece lengthi16384e6:pieces20:');
    const raw = concat([info, new Uint8Array(20), enc.encode('e')]);
    const torrent = concat([enc.encode('d4:info'), raw, enc.encode('e')]);
    expect((await parseTorrent(torrent)).infoHashV1).toBe(sha1(raw));
  });

  it('lists multi-file torrents with UTF-8 paths and skips padding files', async () => {
    const info: Plain = {
      name: 'Álbum 🎵',
      'piece length': 262144,
      pieces: new Uint8Array(20),
      files: [
        { length: 1000, path: ['disc 1', '01 – 春.flac'] },
        { length: 24, path: ['.pad', '24'], attr: 'p' },
        { length: 2000, path: ['cover.jpg'] },
      ],
    };
    const parsed = await parseTorrent(bencode({ info }));
    expect(parsed.files.map((file) => file.path)).toEqual([
      'Álbum 🎵/disc 1/01 – 春.flac',
      'Álbum 🎵/.pad/24',
      'Álbum 🎵/cover.jpg',
    ]);
    expect(parsed.totalSize).toBe(3000);
    expect(parsed.paddingFiles).toBe(1);
  });

  it('prefers name.utf-8 and path.utf-8 when present', async () => {
    const info = {
      name: 'old',
      'name.utf-8': 'новый',
      'piece length': 16384,
      pieces: new Uint8Array(20),
      files: [{ length: 1, path: ['x'], 'path.utf-8': ['файл'] }],
    };
    const parsed = await parseTorrent(bencode({ info }));
    expect(parsed.name).toBe('новый');
    expect(parsed.files[0]?.path).toBe('новый/файл');
  });

  it('reads a v2 file tree and hashes it with SHA-256', async () => {
    const info = {
      'file tree': {
        'a.bin': { '': { length: 100, 'pieces root': new Uint8Array(32) } },
        sub: { 'b.bin': { '': { length: 50, 'pieces root': new Uint8Array(32) } } },
      },
      'meta version': 2,
      name: 'pack',
      'piece length': 16384,
    };
    const parsed = await parseTorrent(bencode({ info }));
    expect(parsed.version).toBe('v2');
    expect(parsed.infoHashV1).toBeNull();
    expect(parsed.infoHashV2).toBe(sha256(bencode(info)));
    expect(parsed.pieceCount).toBeNull();
    expect(parsed.files.map((file) => [file.path, file.size])).toEqual([
      ['pack/a.bin', 100],
      ['pack/sub/b.bin', 50],
    ]);
    expect(magnetLink(parsed, false)).toBe(`magnet:?xt=urn:btmh:1220${parsed.infoHashV2}&dn=pack`);
  });

  it('recognises a hybrid torrent and gives both hashes', async () => {
    const info = {
      'file tree': { 'one.iso': { '': { length: 10 } } },
      length: 10,
      'meta version': 2,
      name: 'one.iso',
      'piece length': 16384,
      pieces: new Uint8Array(20),
    };
    const parsed = await parseTorrent(bencode({ info }));
    expect(parsed.version).toBe('hybrid');
    expect(parsed.infoHashV1).toBe(sha1(bencode(info)));
    expect(parsed.infoHashV2).toBe(sha256(bencode(info)));
    expect(parsed.files).toEqual([{ path: 'one.iso', size: 10, padding: false }]);
  });

  it('merges announce and announce-list tiers without duplicates', async () => {
    const parsed = await parseTorrent(
      bencode({
        announce: 'http://a.example/announce',
        'announce-list': [
          ['http://a.example/announce', 'http://b.example/announce'],
          ['udp://c.example:80'],
        ],
        info: singleInfo,
        'url-list': 'https://mirror.example/notes.txt',
      }),
    );
    expect(parsed.trackers).toEqual([
      ['http://a.example/announce', 'http://b.example/announce'],
      ['udp://c.example:80'],
    ]);
    expect(parsed.webSeeds).toEqual(['https://mirror.example/notes.txt']);
  });

  it('rejects files that are not torrents, with a message for each case', async () => {
    await rejects(bencode([1, 2]), s.notTorrent);
    await rejects(bencode({ announce: 'x' }), s.noInfo);
    await rejects(bencode({ info: { name: 'x', pieces: new Uint8Array(20) } }), s.noPieceLength);
    await rejects(bencode({ info: { name: 'x', 'piece length': 0 } }), s.noPieceLength);
    await rejects(bencode({ info: { name: 'x', 'piece length': 16384 } }), s.noPieces);
    await rejects(
      bencode({
        info: { length: 1, name: 'x', 'piece length': 16384, pieces: new Uint8Array(19) },
      }),
      s.badPieces,
    );
    await rejects(
      bencode({ info: { name: 'x', 'piece length': 16384, pieces: new Uint8Array(20) } }),
      s.noFiles,
    );
    await rejects(
      bencode({
        info: { length: -5, name: 'x', 'piece length': 16384, pieces: new Uint8Array(20) },
      }),
      s.negativeSize,
    );
    await rejects(enc.encode('<html>'), s.notBencode);
  });
});

describe('magnetLink and readout', () => {
  const info = { length: 1, name: 'a b&c.txt', 'piece length': 16384, pieces: new Uint8Array(20) };
  const file = bencode({
    'announce-list': [['udp://t.example:6969/announce']],
    info,
    'url-list': ['https://w.example/x'],
  });

  it('builds a magnet link with escaped name and optional trackers', async () => {
    const parsed = await parseTorrent(file);
    const hash = sha1(bencode(info));
    expect(magnetLink(parsed, false)).toBe(`magnet:?xt=urn:btih:${hash}&dn=a%20b%26c.txt`);
    expect(magnetLink(parsed, true)).toBe(
      `magnet:?xt=urn:btih:${hash}&dn=a%20b%26c.txt&tr=udp%3A%2F%2Ft.example%3A6969%2Fannounce&ws=https%3A%2F%2Fw.example%2Fx`,
    );
  });

  it('summarises the torrent and caps a huge file list', async () => {
    const files = Array.from({ length: MAX_LISTED_FILES + 5 }, (_, index) => ({
      length: index,
      path: [`f${index}`],
    }));
    const readout = await inspectTorrent(
      bencode({
        info: { files, name: 'many', 'piece length': 16384, pieces: new Uint8Array(20) },
        'creation date': 0,
      }),
      options,
    );
    expect(readout.summary?.text).toBe(
      s.summary('many', MAX_LISTED_FILES + 5, formatBytes(504510)),
    );
    const table = readout.sections.find(
      (section) => section.kind === 'table' && section.title === s.fileList,
    );
    expect(table?.kind === 'table' && table.rows.length).toBe(MAX_LISTED_FILES);
    expect(readout.sections).toContainEqual({ kind: 'note', tone: 'info', text: s.moreFiles(5) });
    expect(readout.sections).toContainEqual({ kind: 'note', tone: 'info', text: s.noTrackers });
    const details = readout.sections.find((section) => section.kind === 'rows');
    expect(
      details?.kind === 'rows' && details.rows.find((row) => row.label === s.createdOn)?.value,
    ).toBe(s.utcDate('1970-01-01 00:00:00'));
  });
});

describe('review probes', () => {
  const info = { length: 5, name: 'ü 🎵.flac', 'piece length': 16384, pieces: new Uint8Array(20) };

  it('lists a tracker repeated inside one tier only once', async () => {
    const parsed = await parseTorrent(
      bencode({
        'announce-list': [['udp://t.example:1', 'udp://t.example:1', 'udp://u.example:2']],
        info,
      }),
    );
    expect(parsed.trackers).toEqual([['udp://t.example:1', 'udp://u.example:2']]);
    expect(magnetLink(parsed, true).match(/tr=/g)).toHaveLength(2);
  });

  it('keeps a Unicode name intact and percent-encodes it in the magnet link', async () => {
    const parsed = await parseTorrent(bencode({ info }));
    expect(parsed.name).toBe('ü 🎵.flac');
    expect(magnetLink(parsed, false)).toContain(`dn=${encodeURIComponent('ü 🎵.flac')}`);
  });

  it('ignores bytes after the root dictionary and still hashes only the info span', async () => {
    const padded = concat([bencode({ info }), enc.encode('garbage')]);
    const parsed = await parseTorrent(padded);
    expect(parsed.infoHashV1).toBe(sha1(bencode(info)));
  });

  it('rejects a string length that runs past the end of the file', async () => {
    await rejects(enc.encode('d4:info99999:abce'), s.notBencode);
  });
});
