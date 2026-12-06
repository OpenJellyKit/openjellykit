import { createHash, randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { ToolError } from '@/lib/errors';
import { ALGORITHM_IDS, algorithmForLength, algorithmForTag, type AlgorithmId } from './algorithms';
import { hashBlob } from './digest';
import {
  MAX_ENTRIES,
  MAX_TABLE_ROWS,
  createList,
  createReadout,
  formatLine,
  looksLikeList,
  matchFiles,
  matchKey,
  parseLine,
  parseList,
  verifyList,
  verifyReadout,
  verifyReport,
  type BatchFile,
  type HashFile,
} from './logic';
import { s } from './strings';

const NODE_NAME: Record<AlgorithmId, string> = {
  md5: 'md5',
  sha1: 'sha1',
  sha256: 'sha256',
  sha384: 'sha384',
  sha512: 'sha512',
};

const nodeHex = (algorithm: AlgorithmId, data: Uint8Array | string) =>
  createHash(NODE_NAME[algorithm]).update(data).digest('hex');

async function messageOf(promise: Promise<unknown> | (() => unknown)): Promise<string> {
  try {
    await (typeof promise === 'function' ? promise() : promise);
  } catch (error) {
    expect(error).toBeInstanceOf(ToolError);
    return (error as Error).message;
  }
  throw new Error('expected a ToolError');
}

/** A batch of in-memory files, hashed with node:crypto as a second implementation. */
function batch(contents: Record<string, string>) {
  const entries = Object.entries(contents);
  const files: BatchFile[] = entries.map(([path, text]) => ({
    path,
    size: Buffer.byteLength(text),
  }));
  const reads: string[] = [];
  const hash: HashFile = async (index, algorithm, onBytes) => {
    const [path, text] = entries[index] ?? ['', ''];
    reads.push(`${path}:${algorithm}`);
    await onBytes(Buffer.byteLength(text));
    return nodeHex(algorithm, text);
  };
  return { files, hash, reads };
}

describe('hashBlob (hash-wasm)', () => {
  // FIPS 180 and RFC 1321 test vectors for "abc".
  const ABC: Record<AlgorithmId, string> = {
    md5: '900150983cd24fb0d6963f7d28e17f72',
    sha1: 'a9993e364706816aba3e25717850c26c9cd0d89d',
    sha256: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    sha384:
      'cb00753f45a35e8bb5a03d699ac65007272c32ab0eded1631a8b605a43ff5bed8086072ba1e7cc2358baeca134c825a7',
    sha512:
      'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f',
  };

  it.each(ALGORITHM_IDS)('%s matches the published vector for "abc"', async (algorithm) => {
    expect(await hashBlob(new Blob(['abc']), algorithm)).toEqual({ hex: ABC[algorithm] });
  });

  it.each(ALGORITHM_IDS)('%s of an empty file matches node:crypto', async (algorithm) => {
    expect(await hashBlob(new Blob([]), algorithm)).toEqual({ hex: nodeHex(algorithm, '') });
  });

  it.each(ALGORITHM_IDS)(
    '%s matches node:crypto across chunk boundaries and reports bytes read',
    async (algorithm) => {
      const data = randomBytes(10_007);
      const seen: number[] = [];
      const digest = await hashBlob(
        new Blob([data]),
        algorithm,
        (bytes) => {
          seen.push(bytes);
        },
        1_000,
      );
      expect(digest).toEqual({ hex: nodeHex(algorithm, data) });
      expect(seen).toHaveLength(11);
      expect(seen.at(-1)).toBe(10_007);
    },
  );

  it('hashes UTF-8 text by its bytes', async () => {
    const text = 'naïve café 東京 🌍';
    expect(await hashBlob(new Blob([text]), 'sha256')).toEqual({
      hex: nodeHex('sha256', text),
    });
  });

  it('returns null, not an error, for a file that cannot be read', async () => {
    const broken = {
      size: 10,
      slice: () => ({ arrayBuffer: () => Promise.reject(new Error('NotReadableError')) }),
    } as unknown as Blob;
    expect(await hashBlob(broken, 'md5')).toBeNull();
  });

  it('stops when the progress callback throws (how a cancel arrives)', async () => {
    const stop = new Error('stop');
    await expect(
      hashBlob(
        new Blob([randomBytes(5000)]),
        'sha1',
        () => {
          throw stop;
        },
        1000,
      ),
    ).rejects.toBe(stop);
  });
});

describe('algorithms', () => {
  it('identifies an algorithm by its digest length alone', () => {
    expect(algorithmForLength(32)).toBe('md5');
    expect(algorithmForLength(40)).toBe('sha1');
    expect(algorithmForLength(64)).toBe('sha256');
    expect(algorithmForLength(96)).toBe('sha384');
    expect(algorithmForLength(128)).toBe('sha512');
    expect(algorithmForLength(56)).toBeNull();
    expect(algorithmForLength(0)).toBeNull();
  });

  it('reads the tags the common programs write', () => {
    expect(algorithmForTag('SHA256')).toBe('sha256');
    expect(algorithmForTag('SHA2-256')).toBe('sha256');
    expect(algorithmForTag('sha512')).toBe('sha512');
    expect(algorithmForTag('MD5')).toBe('md5');
    expect(algorithmForTag('SHA1')).toBe('sha1');
    expect(algorithmForTag('BLAKE2b')).toBeNull();
    expect(algorithmForTag('__proto__')).toBeNull();
  });
});

describe('formatLine', () => {
  const hex = nodeHex('sha256', 'x');

  it('writes the GNU text-mode line: hash, two spaces, name', () => {
    expect(formatLine(hex, 'release notes.txt', 'sha256', 'gnu')).toBe(`${hex}  release notes.txt`);
  });

  it('writes the BSD tagged line', () => {
    expect(formatLine(hex, 'a.iso', 'sha256', 'bsd')).toBe(`SHA256 (a.iso) = ${hex}`);
    expect(formatLine('d41d8cd98f00b204e9800998ecf8427e', 'e', 'md5', 'bsd')).toBe(
      'MD5 (e) = d41d8cd98f00b204e9800998ecf8427e',
    );
  });

  it('escapes backslashes and line breaks the way sha256sum does', () => {
    expect(formatLine(hex, 'a\\b\nc\rd', 'sha256', 'gnu')).toBe(`\\${hex}  a\\\\b\\nc\\rd`);
    expect(formatLine(hex, 'x\ny', 'sha256', 'bsd')).toBe(`\\SHA256 (x\\ny) = ${hex}`);
  });

  it('round-trips every name through parseLine, in both styles', () => {
    const names = [
      'plain.txt',
      'with spaces  twice.txt',
      ' leading space',
      '*starts with a star',
      'dir/sub/file.bin',
      'C:\\odd\\windows.txt',
      'line\nbreak',
      'tail\\',
      'Ünïcödé 東京 🌍.txt',
      '(paren) = trick.txt',
      '__proto__',
    ];
    for (const algorithm of ALGORITHM_IDS) {
      const digest = nodeHex(algorithm, 'payload');
      for (const style of ['gnu', 'bsd'] as const) {
        for (const name of names) {
          expect(parseLine(formatLine(digest, name, algorithm, style))).toEqual({
            name,
            hex: digest,
            algorithm,
          });
        }
      }
    }
  });
});

describe('parseLine', () => {
  const md5 = nodeHex('md5', 'a');

  it('reads binary-mode lines and the single-space form', () => {
    expect(parseLine(`${md5} *photo.jpg`)).toEqual({
      name: 'photo.jpg',
      hex: md5,
      algorithm: 'md5',
    });
    expect(parseLine(`${md5} photo.jpg`)).toEqual({
      name: 'photo.jpg',
      hex: md5,
      algorithm: 'md5',
    });
  });

  it('lower-cases upper-case digests', () => {
    expect(parseLine(`${md5.toUpperCase()}  a`)?.hex).toBe(md5);
  });

  it('reads OpenSSL output with no space before the bracket', () => {
    const sha = nodeHex('sha256', 'a');
    expect(parseLine(`SHA2-256(a b.txt)= ${sha}`)).toEqual({
      name: 'a b.txt',
      hex: sha,
      algorithm: 'sha256',
    });
  });

  it('refuses lines that lie or are not checksum lines', () => {
    const sha = nodeHex('sha256', 'a');
    expect(parseLine(`${md5.slice(1)}  short.txt`)).toBeNull(); // 31 digits
    expect(parseLine(`${md5}0  long.txt`)).toBeNull(); // 33 digits
    expect(parseLine(`${md5.slice(0, 31)}g  bad.txt`)).toBeNull(); // not hex
    expect(parseLine(`MD5 (a) = ${sha}`)).toBeNull(); // tag says MD5, digest is SHA-256
    expect(parseLine(`WHIRLPOOL (a) = ${md5}`)).toBeNull(); // unknown tag
    expect(parseLine(`SHA256 (a) ${sha}`)).toBeNull(); // no equals sign
    expect(parseLine(`${md5}  `)).toBeNull(); // no name
    expect(parseLine(`${md5}\tname`)).toBeNull(); // tab is not a separator
    expect(parseLine(`\\${md5}  bad\\escape`)).toBeNull();
    expect(parseLine('hello world')).toBeNull();
    expect(parseLine('')).toBeNull();
  });
});

describe('parseList', () => {
  const a = nodeHex('sha256', 'a');
  const b = nodeHex('sha256', 'b');

  it('reads LF, CRLF and CR line endings, a byte order mark, and comments alike', () => {
    for (const eol of ['\n', '\r\n', '\r']) {
      const list = parseList(`\uFEFF# made by hand${eol}${a}  a.txt${eol}${eol}${b} *b.txt${eol}`);
      expect(list.entries.map((entry) => [entry.name, entry.line])).toEqual([
        ['a.txt', 2],
        ['b.txt', 4],
      ]);
      expect(list.malformed).toEqual([]);
    }
  });

  it('reads a list that mixes styles and algorithms', () => {
    const md5 = nodeHex('md5', 'c');
    const list = parseList(`${a}  a.txt\nMD5 (c.txt) = ${md5}\nSHA256 (b.txt) = ${b}\n`);
    expect(list.entries.map((entry) => entry.algorithm)).toEqual(['sha256', 'md5', 'sha256']);
  });

  it('skips a PGP clear signature and says it was not checked', () => {
    const text = [
      '-----BEGIN PGP SIGNED MESSAGE-----',
      'Hash: SHA512',
      '',
      `${a}  a.iso`,
      `- ${b}  b.iso`,
      '-----BEGIN PGP SIGNATURE-----',
      '',
      'iQIzBAEBCgAdFiEE',
      '=abcd',
      '-----END PGP SIGNATURE-----',
    ].join('\n');
    const list = parseList(text);
    expect(list.signed).toBe(true);
    expect(list.entries.map((entry) => entry.name)).toEqual(['a.iso', 'b.iso']);
    expect(list.malformed).toEqual([]);
  });

  it('counts malformed lines by number and keeps the good ones', () => {
    const list = parseList(`${a}  a\nnot a checksum\n${a.slice(2)}  short\n${b}  b\n`);
    expect(list.entries).toHaveLength(2);
    expect(list.malformed).toEqual([2, 3]);
  });

  it('drops repeated lines and flags names listed with two different digests', () => {
    const list = parseList(`${a}  x\n${a}  x\n${b}  x\n${a}  ./x\n`);
    expect(list.repeated).toBe(2);
    expect(list.conflicting).toEqual(['x']);
    expect(list.entries.map((entry) => entry.hex)).toEqual([a, b]);
  });

  it('treats __proto__ and constructor as ordinary names', () => {
    const list = parseList(`${a}  __proto__\n${b}  constructor\n${a}  hasOwnProperty\n`);
    expect(list.entries.map((entry) => entry.name)).toEqual([
      '__proto__',
      'constructor',
      'hasOwnProperty',
    ]);
    expect(list.conflicting).toEqual([]);
  });

  it('says what is wrong when nothing in it is a checksum line', async () => {
    expect(await messageOf(() => parseList(''))).toBe(s.noChecksumLines);
    expect(await messageOf(() => parseList('   \n# only a comment\n'))).toBe(s.noChecksumLines);
    expect(await messageOf(() => parseList('{"json": true}'))).toBe(s.noChecksumLines);
  });

  it('reads a very long list and refuses one past the limit', async () => {
    const line = (index: number) => `${nodeHex('md5', String(index))}  file-${index}.bin`;
    const lines = Array.from({ length: MAX_ENTRIES }, (_, index) => line(index));
    expect(parseList(lines.join('\n')).entries).toHaveLength(MAX_ENTRIES);
    lines.push(line(MAX_ENTRIES));
    expect(await messageOf(() => parseList(lines.join('\n')))).toBe(s.tooManyEntries('100,000'));
  });

  it('reads a megabyte-long line without hanging', () => {
    const long = 'SHA256 (' + ') = '.repeat(250_000) + 'a'.repeat(64) + '!';
    const list = parseList(`${long}\n${a}  ok\n`);
    expect(list.malformed).toEqual([1]);
    expect(list.entries).toHaveLength(1);
  });
});

describe('looksLikeList', () => {
  it.each([
    'SHA256SUMS',
    'MD5SUMS',
    'sha256sums.txt',
    'SHA512SUMS.asc',
    'ubuntu.iso.sha256',
    'CHECKSUMS',
    'release-checksums.txt',
    'files.md5',
  ])('recognises %s', (name) => expect(looksLikeList(name)).toBe(true));

  it.each(['report.pdf', 'sums-of-money.xlsx', 'photo.jpg', 'sha256.c'])(
    'leaves %s alone',
    (name) => expect(looksLikeList(name)).toBe(false),
  );
});

describe('matchKey and matchFiles', () => {
  const entry = (name: string, line = 1) => ({
    line,
    name,
    hex: nodeHex('md5', name),
    algorithm: 'md5' as const,
  });

  it('compares names in one Unicode form, with forward slashes and no leading ./', () => {
    expect(matchKey('./cafe\u0301.txt')).toBe('café.txt');
    expect(matchKey('.\\dir\\a.txt')).toBe('dir/a.txt');
    expect(matchKey('/abs/./x')).toBe('abs/./x');
    expect(matchKey('././x')).toBe('x');
  });

  it('matches by full path, then by path suffix, then by a unique name', () => {
    const entries = [entry('docs/a.txt'), entry('./b.txt'), entry('deep/c.txt'), entry('gone.txt')];
    const paths = ['release/docs/a.txt', 'b.txt', 'c.txt', 'extra.txt'];
    expect(matchFiles(entries, paths)).toEqual({ fileOf: [0, 1, 2, null], unlisted: [3] });
  });

  it('does not guess between two files that share a name', () => {
    const entries = [entry('one/a.txt'), entry('two/a.txt')];
    expect(matchFiles(entries, ['a.txt'])).toEqual({ fileOf: [null, null], unlisted: [0] });
    expect(matchFiles([entry('a.txt')], ['x/a.txt', 'y/a.txt'])).toEqual({
      fileOf: [null],
      unlisted: [0, 1],
    });
  });

  it('matches a name written in the other Unicode normal form', () => {
    expect(matchFiles([entry('Cafe\u0301 menu.pdf')], ['Café menu.pdf']).fileOf).toEqual([0]);
  });

  it('keeps __proto__ as a file name like any other', () => {
    expect(matchFiles([entry('__proto__')], ['constructor', '__proto__'])).toEqual({
      fileOf: [1],
      unlisted: [0],
    });
  });
});

describe('createList', () => {
  it('writes a list that sha256sum would write, in the order the files were added', async () => {
    const { files, hash } = batch({ 'b.txt': 'bee', 'a b.txt': 'eh bee', 'empty.txt': '' });
    const created = await createList(files, 'sha256', 'gnu', hash);
    expect(created.text).toBe(
      [
        `${nodeHex('sha256', 'bee')}  b.txt`,
        `${nodeHex('sha256', 'eh bee')}  a b.txt`,
        `${nodeHex('sha256', '')}  empty.txt`,
        '',
      ].join('\n'),
    );
    expect(created).toMatchObject({ files: 3, bytes: 9, repeatedNames: [] });
  });

  it('writes every algorithm in both styles, and reads back what it writes', async () => {
    const contents = { 'one.bin': '1', 'dir/two.bin': '22', 'Ünïcödé 🌍.txt': 'ü' };
    const { files, hash } = batch(contents);
    for (const algorithm of ALGORITHM_IDS) {
      for (const style of ['gnu', 'bsd'] as const) {
        const created = await createList(files, algorithm, style, hash);
        const list = parseList(created.text);
        const checked = await verifyList(list, files, hash);
        expect(checked.counts).toEqual({
          match: 3,
          changed: 0,
          unreadable: 0,
          missing: 0,
          unlisted: 0,
        });
      }
    }
  });

  it('warns about names that appear twice', async () => {
    const files = [
      { path: 'a.txt', size: 1 },
      { path: './a.txt', size: 2 },
    ];
    const created = await createList(files, 'md5', 'gnu', async () => nodeHex('md5', 'x'));
    expect(created.repeatedNames).toEqual(['./a.txt']);
    const readout = createReadout(created);
    expect(readout.sections).toContainEqual({
      kind: 'note',
      tone: 'warn',
      text: s.repeatedNames(1, './a.txt'),
    });
  });

  it('reports progress in bytes across the whole batch', async () => {
    const { files, hash } = batch({ a: 'aaaa', b: 'bbbbbb' });
    const seen: [number, number, number, number][] = [];
    await createList(files, 'sha1', 'gnu', hash, (...args) => seen.push(args));
    expect(seen).toEqual([
      [0, 10, 1, 2],
      [4, 10, 1, 2],
      [4, 10, 2, 2],
      [10, 10, 2, 2],
      [10, 10, 2, 2],
    ]);
  });

  it('names a file it cannot read', async () => {
    const files = [{ path: 'gone.mov', size: 5 }];
    expect(await messageOf(createList(files, 'sha256', 'gnu', async () => null))).toBe(
      s.couldNotRead('gone.mov'),
    );
    expect(await messageOf(createList([], 'sha256', 'gnu', async () => null))).toBe(
      s.addFilesFirst,
    );
  });

  it('stops when cancelled', async () => {
    const controller = new AbortController();
    const { files } = batch({ a: 'a', b: 'b' });
    const hash: HashFile = async () => {
      controller.abort();
      return nodeHex('md5', '');
    };
    await expect(
      createList(files, 'md5', 'gnu', hash, undefined, controller.signal),
    ).rejects.toThrow();
  });

  it('shows the list and its figures, and trims a very long preview', async () => {
    const files = Array.from({ length: 2_500 }, (_, index) => ({ path: `f${index}`, size: 1 }));
    const created = await createList(files, 'md5', 'gnu', async () => nodeHex('md5', ''));
    const readout = createReadout(created);
    expect(readout.summary).toEqual({
      tone: 'ok',
      text: s.createdSummary(2_500, '2.44 KB', 'MD5'),
    });
    const code = readout.sections.find((section) => section.kind === 'code');
    expect(code && 'text' in code ? code.text.split('\n') : []).toHaveLength(2_000);
    expect(readout.sections.at(-1)).toEqual({
      kind: 'note',
      tone: 'info',
      text: s.previewTruncated('2,000', '2,500'),
    });
  });
});

describe('verifyList', () => {
  const contents = {
    'good.txt': 'unchanged',
    'edited.txt': 'edited later',
    'extra.txt': 'not listed',
  };
  const listText = [
    `${nodeHex('sha256', 'unchanged')}  good.txt`,
    `${nodeHex('sha256', 'the original')}  edited.txt`,
    `${nodeHex('sha256', 'whatever')}  lost.txt`,
  ].join('\n');

  it('reports each file as matching, changed, missing or not listed', async () => {
    const { files, hash, reads } = batch(contents);
    const result = await verifyList(parseList(listText), files, hash);
    expect(result.counts).toEqual({ match: 1, changed: 1, unreadable: 0, missing: 1, unlisted: 1 });
    expect(result.results.map((entry) => [entry.status, entry.name])).toEqual([
      ['match', 'good.txt'],
      ['changed', 'edited.txt'],
      ['missing', 'lost.txt'],
      ['unlisted', 'extra.txt'],
    ]);
    // The file the list does not name is never read.
    expect(reads).toEqual(['good.txt:sha256', 'edited.txt:sha256']);
  });

  it('says it in words, problems first, and writes a report', async () => {
    const { files, hash } = batch(contents);
    const list = parseList(listText);
    const verification = await verifyList(list, files, hash);
    const readout = verifyReadout(list, verification);
    expect(readout.summary).toEqual({ tone: 'danger', text: s.summaryFailed(1, 0, 3) });
    expect(readout.summary?.text).toBe('1 of 3 listed files have changed.');
    const table = readout.sections.find((section) => section.kind === 'table');
    expect(table && 'rows' in table ? table.rows : []).toEqual([
      [s.statusChanged, 'edited.txt', '2'],
      [s.statusMissing, 'lost.txt', '3'],
      [s.statusUnlisted, 'extra.txt', ''],
      [s.statusMatch, 'good.txt', '1'],
    ]);
    expect(verifyReport(verification)).toBe(
      [
        'good.txt: OK',
        'edited.txt: FAILED',
        `  expected ${nodeHex('sha256', 'the original')}`,
        `  actual   ${nodeHex('sha256', 'edited later')}`,
        'lost.txt: MISSING',
        'extra.txt: NOT LISTED',
        '',
      ].join('\n'),
    );
  });

  it('gives each kind of outcome its own summary', async () => {
    const { files, hash } = batch({ 'a.txt': 'a', 'b.txt': 'b' });
    const run = async (text: string, subset = files) => {
      const list = parseList(text);
      return verifyReadout(list, await verifyList(list, subset, hash)).summary;
    };
    const lineA = `${nodeHex('md5', 'a')}  a.txt`;
    const lineB = `${nodeHex('md5', 'b')}  b.txt`;
    expect(await run(`${lineA}\n${lineB}`)).toEqual({ tone: 'ok', text: s.summaryAllMatch(2) });
    expect(await run(lineA, files.slice(0, 1))).toEqual({
      tone: 'ok',
      text: 'The file matches the list.',
    });
    expect(await run(lineA)).toEqual({ tone: 'warn', text: s.summaryUnlisted(1, 1) });
    expect(await run(`${lineA}\n${lineB}`, files.slice(0, 1))).toEqual({
      tone: 'warn',
      text: s.summaryMissing(1, 1),
    });
  });

  it('reports a file that cannot be read without stopping the rest', async () => {
    const files = [
      { path: 'a', size: 1 },
      { path: 'b', size: 1 },
    ];
    const hash: HashFile = async (index) => (index === 0 ? null : nodeHex('md5', 'b'));
    const list = parseList(`${nodeHex('md5', 'a')}  a\n${nodeHex('md5', 'b')}  b`);
    const result = await verifyList(list, files, hash);
    expect(result.results.map((entry) => entry.status)).toEqual(['unreadable', 'match']);
    expect(verifyReadout(list, result).summary?.text).toBe(s.summaryFailed(0, 1, 2));
    expect(verifyReport(result)).toContain('a: FAILED open or read');
  });

  it('hashes a file once per algorithm even when several lines name it', async () => {
    const { files, hash, reads } = batch({ 'x.bin': 'xyz' });
    const list = parseList(
      [
        `${nodeHex('md5', 'xyz')}  x.bin`,
        `SHA256 (x.bin) = ${nodeHex('sha256', 'xyz')}`,
        `${nodeHex('md5', 'xyz')}  ./x.bin`,
      ].join('\n'),
    );
    const result = await verifyList(list, files, hash);
    expect(reads).toEqual(['x.bin:md5', 'x.bin:sha256']);
    expect(result.counts.match).toBe(2);
  });

  it('checks both lines of a name listed twice: one matches, one is changed', async () => {
    const { files, hash } = batch({ 'twice.txt': 'real' });
    const list = parseList(
      `${nodeHex('sha1', 'real')}  twice.txt\n${nodeHex('sha1', 'fake')}  twice.txt`,
    );
    const result = await verifyList(list, files, hash);
    expect(result.results.map((entry) => entry.status)).toEqual(['match', 'changed']);
    expect(verifyReadout(list, result).sections).toContainEqual({
      kind: 'note',
      tone: 'warn',
      text: s.conflicting(1, 'twice.txt'),
    });
  });

  it('matches Unicode names and names with spaces and path separators', async () => {
    const { files, hash } = batch({
      'Release 1.0/Cafe\u0301 menu.pdf': 'menu',
      'Release 1.0/sub dir/東京 🌍.txt': 'tokyo',
    });
    const list = parseList(
      [
        `${nodeHex('sha256', 'menu')}  ./Café menu.pdf`,
        `${nodeHex('sha256', 'tokyo')} *sub dir/東京 🌍.txt`,
      ].join('\r\n'),
    );
    const result = await verifyList(list, files, hash);
    expect(result.counts.match).toBe(2);
  });

  it('notes malformed lines, repeats and a signature in the readout', async () => {
    const { files, hash } = batch({ a: 'a' });
    const list = parseList(
      `-----BEGIN PGP SIGNED MESSAGE-----\nHash: SHA256\n\n${nodeHex('md5', 'a')}  a\n${nodeHex('md5', 'a')}  a\nrubbish\n-----BEGIN PGP SIGNATURE-----\nxx\n-----END PGP SIGNATURE-----\n`,
    );
    const sections = verifyReadout(list, await verifyList(list, files, hash)).sections;
    expect(sections).toContainEqual({ kind: 'note', tone: 'warn', text: s.malformedLines(1, '6') });
    expect(sections).toContainEqual({ kind: 'note', tone: 'info', text: s.repeated(1) });
    expect(sections).toContainEqual({ kind: 'note', tone: 'info', text: s.signatureNotChecked });
  });

  it('keeps the table to its limit and says so', async () => {
    const count = MAX_TABLE_ROWS + 5;
    const lines = Array.from({ length: count }, (_, index) => `${nodeHex('md5', '')}  f${index}`);
    const list = parseList(lines.join('\n'));
    const result = await verifyList(list, [{ path: 'other', size: 0 }], async () => '');
    const readout = verifyReadout(list, result);
    const table = readout.sections.find((section) => section.kind === 'table');
    expect(table && 'rows' in table ? table.rows : []).toHaveLength(MAX_TABLE_ROWS);
    expect(readout.sections.at(-1)).toEqual({
      kind: 'note',
      tone: 'info',
      text: s.tableTruncated('1,000', '1,006'),
    });
    expect(verifyReport(result).trim().split('\n')).toHaveLength(count + 1);
  });

  it('asks for files when there are none', async () => {
    expect(
      await messageOf(verifyList(parseList(`${nodeHex('md5', '')}  a`), [], async () => null)),
    ).toBe(s.addFilesToCheck);
  });

  it('stops when cancelled between files', async () => {
    const controller = new AbortController();
    const { files } = batch({ a: 'a', b: 'b' });
    const list = parseList(`${nodeHex('md5', 'a')}  a\n${nodeHex('md5', 'b')}  b`);
    const hash: HashFile = async () => {
      controller.abort();
      return '';
    };
    await expect(verifyList(list, files, hash, undefined, controller.signal)).rejects.toThrow();
  });
});

describe('review: published vectors, streaming and list edge cases', () => {
  // FIPS 180-2 / RFC 1321 / RFC 3174 answers, written out rather than computed.
  const EMPTY: Record<AlgorithmId, string> = {
    md5: 'd41d8cd98f00b204e9800998ecf8427e',
    sha1: 'da39a3ee5e6b4b0d3255bfef95601890afd80709',
    sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    sha384:
      '38b060a751ac96384cd9327eb1b1e36a21fdb71114be07434c0cc7bf63f6e1da274edebfe76f65fbd51ad2f14898b95b',
    sha512:
      'cf83e1357eefb8bdf1542850d66d8007d620e4050b5715dc83f4a921d36ce9ce47d0d13c5d85f2b0ff8318d2877eec2f63b931bd47417a81a538327af927da3e',
  };
  const MILLION_A: Record<AlgorithmId, string> = {
    md5: '7707d6ae4e027c70eea2a935c2296f21',
    sha1: '34aa973cd4c4daa4f61eeb2bdbad27316534016f',
    sha256: 'cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0',
    sha384:
      '9d0e1809716474cb086e834e310a4a1ced149e9c00f248527972cec5704c2a5b07b8b3dc38ecc4ebae97ddd87f3d8985',
    sha512:
      'e718483d0ce769644e2e42c7bc15b4638e1f98b13b2044285632a803afa973ebde0ff244877ea60a4cb0432ce577c31beb009c5c2c49aa2e4eadb217ad8cc09b',
  };

  it.each(ALGORITHM_IDS)('%s matches the published empty and million-"a" vectors', async (id) => {
    expect(await hashBlob(new Blob([]), id)).toEqual({ hex: EMPTY[id] });
    const million = new Blob(['a'.repeat(1_000_000)]);
    expect(await hashBlob(million, id)).toEqual({ hex: MILLION_A[id] });
    // The same bytes in odd-sized pieces give the same digest.
    expect(await hashBlob(million, id, undefined, 65_537)).toEqual({ hex: MILLION_A[id] });
  });

  it.each([-1, 0, 1, 4096])(
    'hashes a file of chunk size %+d bytes the same as whole',
    async (d) => {
      const { CHUNK_BYTES } = await import('./digest');
      const data = randomBytes(CHUNK_BYTES + d + (d === 4096 ? CHUNK_BYTES : 0));
      for (const id of ['md5', 'sha256', 'sha512'] as const) {
        expect(await hashBlob(new Blob([data]), id)).toEqual({ hex: nodeHex(id, data) });
      }
    },
  );

  it('streams a 2 GB file a chunk at a time and never asks for more', async () => {
    const { CHUNK_BYTES } = await import('./digest');
    const size = 2 * 1024 ** 3;
    let largest = 0;
    let reads = 0;
    const fake = {
      size,
      slice(start: number, end: number) {
        const length = Math.min(end, size) - start;
        largest = Math.max(largest, length);
        reads += 1;
        // Stop after a few chunks: the point is the shape of the reads.
        if (reads > 4) return { arrayBuffer: () => Promise.reject(new Error('stop')) };
        return { arrayBuffer: () => Promise.resolve(new ArrayBuffer(length)) };
      },
    } as unknown as Blob;
    const seen: number[] = [];
    expect(await hashBlob(fake, 'sha256', (bytes) => void seen.push(bytes))).toBeNull();
    expect(largest).toBe(CHUNK_BYTES);
    expect(seen).toEqual([1, 2, 3, 4].map((n) => n * CHUNK_BYTES));
  });

  it('reads upper-case BSD digests, lower-case tags, and dashes and spaces in names', () => {
    const sha = nodeHex('sha256', 'x');
    const list = parseList(
      [
        `sha256 (-rf.txt) = ${sha.toUpperCase()}`,
        `${sha}  --help`,
        `${sha}  name with  two spaces .txt`,
        '',
        '   ',
        '# comment',
        'not a checksum line at all',
      ].join('\r\n'),
    );
    expect(list.entries.map((entry) => [entry.name, entry.hex])).toEqual([
      ['-rf.txt', sha],
      ['--help', sha],
      ['name with  two spaces .txt', sha],
    ]);
    expect(list.malformed).toEqual([7]);
  });

  it('never writes a byte order mark or a carriage return', async () => {
    const { files, hash } = batch({ 'a b.txt': 'a', 'c.txt': 'c' });
    for (const style of ['gnu', 'bsd'] as const) {
      const created = await createList(files, 'sha256', style, hash);
      expect(created.text).not.toMatch(/\r|﻿/);
      expect(created.text.endsWith('\n')).toBe(true);
    }
  });

  it('refuses digest lengths no offered algorithm has, and says which lengths it reads', async () => {
    const sha224 = createHash('sha224').update('x').digest('hex');
    expect(await messageOf(() => parseList(`${sha224}  x.txt`))).toBe(s.noChecksumLines);
    try {
      parseList(`${sha224}  x.txt`);
    } catch (error) {
      expect((error as ToolError).detail).toBe(s.notAList);
    }
  });

  it('compares digests ignoring case and nothing else', async () => {
    const { files, hash } = batch({ 'a.txt': 'a' });
    const hex = nodeHex('sha1', 'a');
    const check = async (line: string) =>
      (await verifyList(parseList(line), files, hash)).counts.match;
    expect(await check(`${hex.toUpperCase()}  a.txt`)).toBe(1);
    const wrong = `${hex.slice(0, -1)}${hex.endsWith('0') ? '1' : '0'}`;
    expect(await check(`${wrong}  a.txt`)).toBe(0);
  });

  it('never says all is well when a listed file is missing or nothing matched', async () => {
    const { files, hash } = batch({ 'a.txt': 'a' });
    const list = parseList(`${nodeHex('md5', 'a')}  a.txt\n${nodeHex('md5', 'b')}  b.txt`);
    const summary = verifyReadout(list, await verifyList(list, files, hash)).summary;
    expect(summary?.tone).toBe('warn');
    const none = parseList(`${nodeHex('md5', 'b')}  b.txt`);
    const nothing = verifyReadout(none, await verifyList(none, files, hash)).summary;
    expect(nothing?.tone).not.toBe('ok');
  });
});

describe('matching two batch files that have the same name', () => {
  it('does not pick one of two dropped files that share the listed name', async () => {
    const entry = { line: 1, name: 'a.txt', hex: nodeHex('md5', 'b'), algorithm: 'md5' as const };
    // Two files called a.txt, from two drops: the list line cannot say which it means.
    expect(matchFiles([entry], ['a.txt', 'a.txt']).fileOf).toEqual([null]);
    const files: BatchFile[] = [
      { path: 'a.txt', size: 1 },
      { path: 'a.txt', size: 1 },
    ];
    const hash: HashFile = async (index, algorithm) => nodeHex(algorithm, index === 0 ? 'a' : 'b');
    const result = await verifyList(parseList(`${entry.hex}  a.txt`), files, hash);
    // Never "changed" on the strength of a guess.
    expect(result.counts.changed).toBe(0);
    expect(result.counts.missing).toBe(1);
  });
});

describe('copy', () => {
  it('names the list formats, not the programs that write them', async () => {
    const { default: meta } = await import('./meta');
    const shipped = JSON.stringify({ meta, strings: s });
    expect(shipped).not.toMatch(/\b(sha\d*sum|md5sum|cksum|shasum|openssl)\b/i);
  });
});
