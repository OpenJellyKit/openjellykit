import { describe, expect, it } from 'vitest';
import {
  detectKind,
  kindForMime,
  MAX_DIRECTORY_BYTES,
  mayHaveJsonComments,
  sniffText,
  SNIFF_BYTES,
  stripJsonComments,
  UNKNOWN_KIND,
  voteDelimiter,
} from './file-detect';
import { kindById } from './file-kinds';
import {
  be32,
  bytes,
  fileOf,
  gif,
  isoMedia,
  jpeg,
  le16,
  le32,
  pdf,
  png,
  sparseFile,
  textFile,
  tiff,
  wav,
  webpExtended,
  zip,
} from './file.fixtures';

const OFFICE = 'application/vnd.openxmlformats-officedocument.';

async function kindOf(name: string, content: Parameters<typeof bytes>[0], type = '') {
  return (await detectKind(fileOf(name, content, type))).kind;
}

describe('signatures', () => {
  const cases: [label: string, content: Parameters<typeof bytes>[0], kind: string][] = [
    ['PDF', pdf('1 0 obj\n<< /Type /Catalog >>\nendobj'), 'application/pdf'],
    ['PNG', png(2, 2), 'image/png'],
    ['JPEG', jpeg(8, 8), 'image/jpeg'],
    ['GIF', gif(1, 1, 1), 'image/gif'],
    ['WebP', webpExtended(4, 4, 0), 'image/webp'],
    ['BMP', bytes('BM', le32(70), le32(0), le32(54), le32(40), le32(1), le32(1)), 'image/bmp'],
    [
      'ICO',
      bytes([0, 0, 1, 0], le16(1), [16, 16, 0, 0], le16(1), le16(32), le32(0), le32(22)),
      'image/x-icon',
    ],
    ['TIFF little-endian', bytes(tiff([[256, 4]])), 'image/tiff'],
    ['TIFF big-endian', bytes('MM', [0, 42, 0, 0, 0, 8, 0, 0]), 'image/tiff'],
    ['HEIC', isoMedia('heic', ['mif1', 'heic']), 'image/heic'],
    ['HEIC (heix)', isoMedia('heix', ['mif1']), 'image/heic'],
    ['HEIC (hevc)', isoMedia('hevc', ['msf1']), 'image/heic'],
    ['HEIC (hevx)', isoMedia('hevx', ['msf1']), 'image/heic'],
    ['HEIF (mif1)', isoMedia('mif1', ['miaf']), 'image/heic'],
    ['HEIF sequence (msf1)', isoMedia('msf1', ['hevc']), 'image/heic'],
    ['HEIF (heim)', isoMedia('heim', ['mif1']), 'image/heic'],
    ['HEIF (heis)', isoMedia('heis', ['mif1']), 'image/heic'],
    ['HEIC by compatible brand', isoMedia('mif1', ['heic']), 'image/heic'],
    ['AVIF', isoMedia('avif', ['mif1', 'miaf']), 'image/avif'],
    ['AVIF by compatible brand', isoMedia('mif1', ['avif']), 'image/avif'],
    ['JPEG XL', bytes([0xff, 0x0a, 0, 0]), 'image/jxl'],
    ['Photoshop', bytes('8BPS', [0, 1]), 'image/vnd.adobe.photoshop'],
    ['MP3 with a tag', bytes('ID3', [3, 0, 0, 0, 0, 0, 0]), 'audio/mpeg'],
    ['MP3 frame', bytes([0xff, 0xfb, 0x90, 0x64]), 'audio/mpeg'],
    ['AAC', bytes([0xff, 0xf1, 0x50, 0x80]), 'audio/aac'],
    ['WAV', wav(1), 'audio/wav'],
    ['FLAC', bytes('fLaC', [0, 0, 0, 34]), 'audio/flac'],
    ['MIDI', bytes('MThd', be32(6)), 'audio/midi'],
    ['AIFF', bytes('FORM', be32(4), 'AIFF'), 'audio/aiff'],
    ['Opus', bytes('OggS', new Array(24).fill(0), 'OpusHead'), 'audio/opus'],
    ['Vorbis', bytes('OggS', new Array(24).fill(0), [1], 'vorbis'), 'audio/ogg'],
    ['Theora', bytes('OggS', new Array(24).fill(0), [0x80], 'theora'), 'video/ogg'],
    [
      'Matroska',
      bytes([0x1a, 0x45, 0xdf, 0xa3], [0x42, 0x82, 0x88], 'matroska'),
      'video/x-matroska',
    ],
    ['WebM', bytes([0x1a, 0x45, 0xdf, 0xa3], [0x42, 0x82, 0x84], 'webm'), 'video/webm'],
    ['AVI', bytes('RIFF', le32(4), 'AVI '), 'video/x-msvideo'],
    ['MPEG', bytes([0, 0, 1, 0xba, 0x44]), 'video/mpeg'],
    ['MP4', isoMedia('isom', ['isom', 'mp41']), 'video/mp4'],
    ['QuickTime', isoMedia('qt  '), 'video/quicktime'],
    ['M4A', isoMedia('M4A ', ['mp42']), 'audio/mp4'],
    ['3GP', isoMedia('3gp5'), 'video/3gpp'],
    ['gzip', bytes([0x1f, 0x8b, 8, 0]), 'application/gzip'],
    ['7-Zip', bytes([0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c, 0, 4]), 'application/x-7z-compressed'],
    ['RAR', bytes([0x52, 0x61, 0x72, 0x21, 0x1a, 0x07, 1, 0]), 'application/vnd.rar'],
    ['xz', bytes([0xfd, 0x37, 0x7a, 0x58, 0x5a, 0, 0]), 'application/x-xz'],
    ['bzip2', bytes('BZh9', [0x31, 0x41]), 'application/x-bzip2'],
    ['Zstandard', bytes([0x28, 0xb5, 0x2f, 0xfd, 0]), 'application/zstd'],
    ['tar', bytes(new Array(257).fill(0), 'ustar', [0]), 'application/x-tar'],
    ['WOFF', bytes('wOFF', [0, 1, 0, 0]), 'font/woff'],
    ['WOFF2', bytes('wOF2', [0, 1, 0, 0]), 'font/woff2'],
    ['OpenType', bytes('OTTO', [0, 9]), 'font/otf'],
    ['TrueType', bytes([0, 1, 0, 0, 0, 12, 0, 0x80]), 'font/ttf'],
    ['SQLite', bytes('SQLite format 3', [0, 0x10, 0]), 'application/x-sqlite3'],
    ['Parquet', bytes('PAR1', [1, 2, 3, 4], 'PAR1'), 'application/vnd.apache.parquet'],
    ['RTF', bytes('{\\rtf1\\ansi Hello}'), 'application/rtf'],
    ['binary glTF', bytes('glTF', le32(2)), 'model/gltf-binary'],
    ['binary property list', bytes('bplist00', [0xd1]), 'application/x-plist'],
    [
      'this site’s encrypted file',
      bytes([0x89, 0x45, 0x4e, 0x43, 1]),
      'application/x-encrypted-file',
    ],
    [
      'torrent',
      bytes('d8:announce30:http://tracker.example/announce4:infod4:name1:ae'),
      'application/x-bittorrent',
    ],
    ['ELF', bytes([0x7f, 0x45, 0x4c, 0x46, 2, 1]), 'application/x-elf'],
    [
      'Windows program',
      bytes('MZ', new Array(58).fill(0), le32(64), 'PE', [0, 0]),
      'application/vnd.microsoft.portable-executable',
    ],
  ];

  it.each(cases)(
    'recognises %s by its bytes, whatever it is called',
    async (_label, content, kind) => {
      expect(kindById(kind), kind).toBeDefined();
      const detection = await detectKind(fileOf('download', content));
      expect(detection.kind).toBe(kind);
      expect(detection.confidence).toBe('content');
      expect(detection.mismatch).toBe(false);
    },
  );

  it('finds a PDF marker behind leading junk, but not one that text merely mentions', async () => {
    expect(await kindOf('scan.pdf', bytes([0, 0, 0xff, 0xfe], pdf('x')))).toBe('application/pdf');
    expect(await kindOf('scan.pdf', bytes('\n\n', pdf('x')))).toBe('application/pdf');
    expect(await kindOf('notes.md', 'A PDF starts with %PDF-1.7 and then objects.')).toBe(
      'text/markdown',
    );
  });

  it('does not take text that starts like a signature for that format', async () => {
    expect(await kindOf('a.txt', 'BM is short for bitmap')).toBe('text/plain');
    expect(await kindOf('a.txt', 'true or false')).toBe('text/plain');
    expect(await kindOf('a.txt', 'MZ was here')).toBe('text/plain');
    expect(await kindOf('a.txt', 'd4:in')).toBe('text/plain');
  });

  it('lets the name choose within a container that does not say which member it is', async () => {
    expect(await kindOf('clip.mov', isoMedia('isom'))).toBe('video/quicktime');
    expect(await kindOf('song.m4a', isoMedia('isom'))).toBe('audio/mp4');
    expect(await kindOf('sound.weba', bytes([0x1a, 0x45, 0xdf, 0xa3], 'webm'))).toBe('audio/webm');
    const detection = await detectKind(fileOf('clip.mov', isoMedia('isom')));
    expect(detection.mismatch).toBe(false);
  });

  it('tells old Office formats apart by name, and admits it cannot without one', async () => {
    const compound = bytes([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]);
    expect(await kindOf('report.doc', compound)).toBe('application/msword');
    expect(await kindOf('sheet.xls', compound)).toBe('application/vnd.ms-excel');
    expect(await kindOf('mail.msg', compound)).toBe('application/vnd.ms-outlook');
    expect(await kindOf('mystery', compound)).toBe(UNKNOWN_KIND);
  });
});

describe('ZIP containers', () => {
  const containers: [label: string, entries: Parameters<typeof zip>[0], kind: string][] = [
    [
      'Word',
      [{ name: '[Content_Types].xml' }, { name: 'word/document.xml', data: '<w/>' }],
      `${OFFICE}wordprocessingml.document`,
    ],
    [
      'Excel',
      [{ name: '[Content_Types].xml' }, { name: 'xl/workbook.xml' }],
      `${OFFICE}spreadsheetml.sheet`,
    ],
    ['PowerPoint', [{ name: 'ppt/presentation.xml' }], `${OFFICE}presentationml.presentation`],
    [
      'EPUB',
      [{ name: 'mimetype', data: 'application/epub+zip' }, { name: 'OEBPS/content.opf' }],
      'application/epub+zip',
    ],
    [
      'OpenDocument text',
      [
        { name: 'mimetype', data: 'application/vnd.oasis.opendocument.text' },
        { name: 'content.xml' },
      ],
      'application/vnd.oasis.opendocument.text',
    ],
    [
      'OpenDocument spreadsheet',
      [{ name: 'mimetype', data: 'application/vnd.oasis.opendocument.spreadsheet' }],
      'application/vnd.oasis.opendocument.spreadsheet',
    ],
    [
      'Android package',
      [{ name: 'AndroidManifest.xml' }, { name: 'classes.dex' }],
      'application/vnd.android.package-archive',
    ],
    [
      'Java archive',
      [{ name: 'META-INF/MANIFEST.MF' }, { name: 'Main.class' }],
      'application/java-archive',
    ],
  ];

  it.each(containers)('looks inside a ZIP and finds a %s file', async (_label, entries, kind) => {
    const detection = await detectKind(fileOf('download.zip', zip(entries)));
    expect(detection.kind).toBe(kind);
    expect(detection.confidence).toBe('container');
    // Naming a ZIP-based document .zip is not a lie.
    expect(detection.mismatch).toBe(false);
  });

  it('reports a plain archive with its entry count, size and encryption', async () => {
    const detection = await detectKind(
      fileOf(
        'bundle.zip',
        zip([
          { name: 'a.txt', data: 'hello' },
          { name: 'b.txt', data: 'world!', encrypted: true },
        ]),
      ),
    );
    expect(detection.kind).toBe('application/zip');
    expect(detection.zip).toMatchObject({
      entries: 2,
      uncompressedBytes: 11,
      encrypted: true,
      partial: false,
    });
    expect(detection.zip?.names).toEqual(['a.txt', 'b.txt']);
  });

  it('recognises an empty archive', async () => {
    const detection = await detectKind(fileOf('empty.zip', zip([])));
    expect(detection.kind).toBe('application/zip');
    expect(detection.zip?.entries).toBe(0);
  });

  it('survives a ZIP cut off before its table of contents', async () => {
    const whole = zip([{ name: 'word/document.xml', data: 'x'.repeat(100) }]);
    const detection = await detectKind(fileOf('cut.docx', whole.subarray(0, 60)));
    // The first entry's name is still in the local header.
    expect(detection.kind).toBe(`${OFFICE}wordprocessingml.document`);
  });

  it('calls a .docx that is only a ZIP a mismatch', async () => {
    const detection = await detectKind(fileOf('fake.docx', zip([{ name: 'readme.txt' }])));
    expect(detection.kind).toBe('application/zip');
    expect(detection.mismatch).toBe(true);
    expect(detection.extensionKind).toBe(`${OFFICE}wordprocessingml.document`);
  });

  it('never reads more than the cap of a huge table of contents', async () => {
    // An end record claiming a 300 MB table at offset 0 of a 2 GB file.
    const size = 2 * 1024 ** 3;
    const end = bytes(
      [0x50, 0x4b, 5, 6],
      le16(0),
      le16(0),
      le16(9),
      le16(9),
      le32(300 * 1024 ** 2),
      le32(0),
      le16(0),
    );
    const file = sparseFile('huge.zip', size, bytes([0x50, 0x4b, 3, 4]));
    const original = file.slice.bind(file);
    file.slice = (start = 0, stop = size) => {
      const inner = original(start, stop);
      return {
        arrayBuffer: async () => {
          const buffer = new Uint8Array(await inner.arrayBuffer());
          if (stop === size) buffer.set(end, buffer.length - end.length);
          return buffer.buffer;
        },
      };
    };
    const detection = await detectKind(file);
    expect(detection.kind).toBe('application/zip');
    expect(file.bytesRead()).toBeLessThanOrEqual(2 * SNIFF_BYTES + MAX_DIRECTORY_BYTES);
  });
});

describe('text', () => {
  it('reads UTF-8, with and without a byte order mark', () => {
    expect(sniffText(bytes('plain'), true)).toMatchObject({
      text: 'plain',
      encoding: 'utf-8',
      bom: false,
    });
    expect(sniffText(bytes([0xef, 0xbb, 0xbf], 'marked'), true)).toMatchObject({
      text: 'marked',
      bom: true,
    });
    expect(sniffText(new TextEncoder().encode('naïve café'), true)?.text).toBe('naïve café');
  });

  it('reads UTF-16 in both byte orders', () => {
    expect(sniffText(bytes([0xff, 0xfe], [0x68, 0, 0x69, 0]), true)).toMatchObject({
      text: 'hi',
      encoding: 'utf-16le',
    });
    expect(sniffText(bytes([0xfe, 0xff], [0, 0x68, 0, 0x69]), true)).toMatchObject({
      text: 'hi',
      encoding: 'utf-16be',
    });
  });

  it('falls back to Windows-1252 for legacy text', () => {
    const sample = sniffText(
      bytes('caf', [0xe9], ' cr', [0xe8], 'me br', [0xfb], 'l', [0xe9], 'e, na', [0xef], 've'),
      true,
    );
    expect(sample).toMatchObject({ encoding: 'windows-1252', text: 'café crème brûlée, naïve' });
  });

  it('rejects anything with a NUL byte or mostly unprintable bytes', () => {
    expect(sniffText(bytes('abc', [0], 'def'), true)).toBeNull();
    expect(sniffText(bytes([0x81, 0x8d, 0x8f, 0x90, 0x9d, 1, 2, 3, 0xff, 0xfd]), true)).toBeNull();
    expect(sniffText(bytes(), true)).toBeNull();
  });

  it('allows a sample that stops in the middle of a character, but only a sample', () => {
    const cut = new TextEncoder().encode('price: 5 €').subarray(0, 11);
    expect(sniffText(cut, false)?.encoding).toBe('utf-8');
    expect(sniffText(cut, true)?.encoding).toBe('windows-1252');
  });

  const shapes: [label: string, name: string, text: string, kind: string][] = [
    ['JSON', 'data', '{"a": [1, 2, 3]}', 'application/json'],
    ['a JSON array', 'data.txt', '[{"a":1},{"a":2}]', 'application/json'],
    ['JSON Lines', 'events', '{"a":1}\n{"a":2}\n{"a":3}\n', 'application/x-ndjson'],
    ['JSON with comments', 'settings', '{\n  // editor\n  "tab": 2,\n}', 'application/json5'],
    ['GeoJSON', 'map', '{"type":"FeatureCollection","features":[]}', 'application/geo+json'],
    [
      'a notebook',
      'analysis',
      '{"cells":[],"nbformat":4,"metadata":{}}',
      'application/x-ipynb+json',
    ],
    ['XML', 'feed', '<?xml version="1.0"?>\n<catalog><item/></catalog>', 'application/xml'],
    [
      'SVG',
      'logo',
      '<?xml version="1.0"?>\n<!-- made by hand -->\n<svg xmlns="http://www.w3.org/2000/svg"/>',
      'image/svg+xml',
    ],
    ['SVG without a declaration', 'logo', '<svg viewBox="0 0 10 10"></svg>', 'image/svg+xml'],
    [
      'RSS',
      'news',
      '<?xml version="1.0"?><rss version="2.0"><channel/></rss>',
      'application/rss+xml',
    ],
    [
      'Atom',
      'news',
      '<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"/>',
      'application/atom+xml',
    ],
    ['GPX', 'ride', '<?xml version="1.0"?><gpx version="1.1"></gpx>', 'application/gpx+xml'],
    [
      'KML',
      'place',
      '<?xml version="1.0"?><kml xmlns="http://www.opengis.net/kml/2.2"/>',
      'application/vnd.google-earth.kml+xml',
    ],
    ['HTML', 'page', '<!DOCTYPE html>\n<html><body>Hi</body></html>', 'text/html'],
    [
      'a PEM file',
      'cert',
      '-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----',
      'application/x-pem-file',
    ],
    [
      'a PGP key',
      'key',
      '-----BEGIN PGP PUBLIC KEY BLOCK-----\n\nmQ==\n-----END PGP PUBLIC KEY BLOCK-----',
      'application/pgp-keys',
    ],
    [
      'an SSH public key',
      'id',
      'ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGtq user@host',
      'application/x-ssh-public-key',
    ],
    ['a vCard', 'contact', 'BEGIN:VCARD\nVERSION:4.0\nFN:Ada\nEND:VCARD', 'text/vcard'],
    ['a calendar', 'invite', 'BEGIN:VCALENDAR\nVERSION:2.0\nEND:VCALENDAR', 'text/calendar'],
    ['WebVTT', 'captions', 'WEBVTT\n\n00:01.000 --> 00:02.000\nHello', 'text/vtt'],
    ['SubRip', 'captions', '1\n00:00:01,000 --> 00:00:02,000\nHello\n', 'application/x-subrip'],
    [
      'an email',
      'message',
      'From: a@example.org\nTo: b@example.org\nSubject: Hi\n\nBody',
      'message/rfc822',
    ],
    [
      'a mailbox',
      'archive',
      'From ada@example.org Thu Jan  1 00:00:00 2026\nSubject: Hi\n\nBody',
      'application/mbox',
    ],
    ['CSV', 'export', 'name,age,city\nAda,36,London\nAlan,41,Wilmslow\n', 'text/csv'],
    ['semicolon CSV', 'export', 'name;age\nAda;36\nAlan;41\n', 'text/csv'],
    ['TSV', 'export', 'name\tage\nAda\t36\nAlan\t41\n', 'text/tab-separated-values'],
    ['a shell script', 'run', '#!/usr/bin/env bash\necho hi\n', 'text/x-shellscript'],
    [
      'plain text',
      'notes',
      'Just a few words on a line.\nAnd another, with a comma.\n',
      'text/plain',
    ],
  ];

  it.each(shapes)('recognises %s from its contents', async (_label, name, text, kind) => {
    const detection = await detectKind(textFile(name, text));
    expect(detection.kind).toBe(kind);
    expect(detection.confidence).toBe('text');
    expect(detection.mismatch).toBe(false);
  });

  const named: [name: string, kind: string][] = [
    ['README.md', 'text/markdown'],
    ['config.yaml', 'application/yaml'],
    ['config.yml', 'application/yaml'],
    ['Cargo.toml', 'application/toml'],
    ['settings.ini', 'text/x-ini'],
    ['schema.sql', 'application/sql'],
    ['app.js', 'text/javascript'],
    ['app.ts', 'application/typescript'],
    ['site.css', 'text/css'],
    ['theme.scss', 'text/x-scss'],
    ['tool.py', 'text/x-python'],
    ['flow.mmd', 'text/vnd.mermaid'],
    ['schema.graphql', 'application/graphql'],
    ['grade.cube', 'text/x-cube-lut'],
  ];

  it.each(named)('takes %s on the word of its extension', async (name, kind) => {
    const detection = await detectKind(
      textFile(name, 'alpha, beta\ngamma, delta\nepsilon, zeta\n'),
    );
    expect(detection.kind).toBe(kind);
    expect(detection.confidence).toBe('extension');
  });

  it('lets unmistakable contents beat a textual extension, without calling it a mismatch', async () => {
    const detection = await detectKind(textFile('data.txt', '{"valid": true}'));
    expect(detection.kind).toBe('application/json');
    expect(detection.mismatch).toBe(false);
  });

  it('keeps a broken .json as JSON, so the error can be shown', async () => {
    expect(await kindOf('broken.json', '{"a": 1,, }')).toBe('application/json');
    expect(await kindOf('broken', '{"a": 1,, }')).toBe('application/json');
  });

  it('judges JSON too large to parse here by how it opens', async () => {
    const big = `[${'{"id":1,"name":"x"},'.repeat(5000)}{"id":2}]`;
    expect(big.length).toBeGreaterThan(SNIFF_BYTES);
    const detection = await detectKind(textFile('big', big));
    expect(detection.kind).toBe('application/json');
    expect(detection.text?.complete).toBe(false);
  });

  it('believes a format with a text form and no marker of its own', async () => {
    expect(await kindOf('part.stl', 'solid part\nfacet normal 0 0 1\nendsolid part\n')).toBe(
      'model/stl',
    );
  });
});

describe('mismatches', () => {
  it('reports the real contents and what the name claimed', async () => {
    const detection = await detectKind(fileOf('holiday.pdf', jpeg(8, 8)));
    expect(detection).toMatchObject({
      kind: 'image/jpeg',
      mismatch: true,
      extensionKind: 'application/pdf',
    });
  });

  it('reports a wrong extension within one family too', async () => {
    const detection = await detectKind(fileOf('photo.jpg', png(2, 2)));
    expect(detection).toMatchObject({
      kind: 'image/png',
      mismatch: true,
      extensionKind: 'image/jpeg',
    });
  });

  const honest: [name: string, content: Parameters<typeof bytes>[0]][] = [
    ['photo.jpeg', jpeg(8, 8)],
    ['photo.jfif', jpeg(8, 8)],
    ['photo.heif', isoMedia('mif1', ['heic'])],
    ['scan.tif', bytes(tiff([[256, 4]]))],
    ['page.htm', '<!doctype html><html></html>'],
    ['notes.txt', 'name,age\nAda,36\nAlan,41\n'],
    ['data.csv', '{"a":1}'],
    ['book.zip', zip([{ name: 'mimetype', data: 'application/epub+zip' }])],
    ['song.ogg', bytes('OggS', new Array(24).fill(0), 'OpusHead')],
    ['clip.m4v', isoMedia('isom')],
    ['cert.crt', '-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----'],
    ['unknown.xyz', png(2, 2)],
    ['noextension', png(2, 2)],
  ];

  it.each(honest)('does not call %s a mismatch', async (name, content) => {
    expect((await detectKind(fileOf(name, content))).mismatch).toBe(false);
  });

  it('says a file named as a format it is not is unknown, and mismatched', async () => {
    const detection = await detectKind(fileOf('broken.pdf', bytes([1, 2, 3, 0, 250, 251, 252])));
    expect(detection).toMatchObject({
      kind: UNKNOWN_KIND,
      confidence: 'none',
      mismatch: true,
      extensionKind: 'application/pdf',
    });
  });

  it('calls text under a binary name what it is', async () => {
    const detection = await detectKind(textFile('report.pdf', 'This is only text.'));
    expect(detection).toMatchObject({
      kind: 'text/plain',
      mismatch: true,
      extensionKind: 'application/pdf',
    });
  });
});

describe('fallbacks and limits', () => {
  it('reports an empty file as empty and reads nothing', async () => {
    const file = sparseFile('nothing.png', 0);
    const detection = await detectKind(file);
    expect(detection).toMatchObject({
      empty: true,
      kind: UNKNOWN_KIND,
      confidence: 'none',
      mismatch: false,
    });
    expect(file.reads).toEqual([]);
  });

  it('takes a signature-less binary format on the word of its extension', async () => {
    const detection = await detectKind(fileOf('part.stl', bytes(new Array(84).fill(0), [1, 2, 3])));
    expect(detection).toMatchObject({
      kind: 'model/stl',
      confidence: 'extension',
      mismatch: false,
    });
  });

  it('uses the type the browser reported only when nothing else is known', async () => {
    const blob = bytes([0, 1, 2, 3, 250]);
    expect(await kindOf('download', blob, 'application/x-brotli')).toBe('application/x-brotli');
    // A reported type never overrides bytes that say otherwise.
    expect(await kindOf('download', blob, 'image/png')).toBe(UNKNOWN_KIND);
    expect(await kindOf('download', png(1, 1), 'application/pdf')).toBe('image/png');
  });

  it('gives up honestly on unknown bytes', async () => {
    const detection = await detectKind(fileOf('mystery.bin', bytes([0, 255, 3, 0, 9, 200, 0])));
    expect(detection).toMatchObject({ kind: UNKNOWN_KIND, confidence: 'none', mismatch: false });
  });

  it('reads only the first and last 64 KiB of a 2 GB file', async () => {
    const size = 2 * 1024 ** 3;
    const file = sparseFile('film.mp4', size, isoMedia('isom'));
    const detection = await detectKind(file);
    expect(detection.kind).toBe('video/mp4');
    expect(file.reads).toEqual([
      [0, SNIFF_BYTES],
      [size - SNIFF_BYTES, size],
    ]);
    expect(file.bytesRead()).toBe(2 * SNIFF_BYTES);
  });

  it('reads a small file once', async () => {
    const file = sparseFile('tiny.png', 80, png(1, 1));
    await detectKind(file);
    expect(file.reads).toEqual([[0, 80]]);
  });

  it('passes on the browser’s error when the file cannot be read', async () => {
    const gone = {
      name: 'cloud.pdf',
      size: 10,
      slice: () => ({
        arrayBuffer: () => Promise.reject(new DOMException('gone', 'NotReadableError')),
      }),
    };
    await expect(detectKind(gone)).rejects.toMatchObject({ name: 'NotReadableError' });
  });
});

describe('helpers', () => {
  it('finds a kind by MIME type or alias, ignoring parameters', () => {
    expect(kindForMime('image/jpeg')?.id).toBe('image/jpeg');
    expect(kindForMime('image/heif')?.id).toBe('image/heic');
    expect(kindForMime('application/x-zip-compressed')?.id).toBe('application/zip');
    expect(kindForMime('text/csv; charset=utf-8')?.id).toBe('text/csv');
    expect(kindForMime('application/octet-stream')).toBeUndefined();
    expect(kindForMime('')).toBeUndefined();
    expect(kindForMime(undefined)).toBeUndefined();
  });

  it('votes for the delimiter the lines agree on', () => {
    expect(voteDelimiter('a,b,c\n1,2,3\n4,5,6')).toEqual({ delimiter: ',', columns: 3 });
    expect(voteDelimiter('a;b\n1;2\n3;4')).toEqual({ delimiter: ';', columns: 2 });
    expect(voteDelimiter('a\tb\n1\t2')).toEqual({ delimiter: '\t', columns: 2 });
    expect(voteDelimiter('a,"b,c",d\n1,"2,3",4\n5,6,7')).toEqual({ delimiter: ',', columns: 3 });
    expect(voteDelimiter('one line, only')).toBeNull();
    expect(voteDelimiter('Dear Ada, hello.\nNo commas here\nNor here\nNor here')).toBeNull();
  });

  it('strips comments and trailing commas, leaving strings alone', () => {
    expect(
      JSON.parse(stripJsonComments('{"a": "// not a comment", /* b */ "c": [1, 2,], }')),
    ).toEqual({
      a: '// not a comment',
      c: [1, 2],
    });
    const cases: [text: string, stripped: string][] = [
      // Untouched: nothing to strip, comment marks inside strings, an escaped quote before one.
      ['{"a": [1, 2]}', '{"a": [1, 2]}'],
      ['{"a": "x\\"// still text"}', '{"a": "x\\"// still text"}'],
      ['["/* not */", "a, b"]', '["/* not */", "a, b"]'],
      // A line comment runs to the end of its line and leaves the line break.
      ['[1, // one\n 2]', '[1, \n 2]'],
      ['// first\n{}// last', '\n{}'],
      ['{/* a */"b"/* c */:/**/1}', '{"b":1}'],
      // Cut off mid-way: a comment or a string that never closes.
      ['[1] /* open', '[1] '],
      ['["never closed // not a comment', '["never closed // not a comment'],
      ['["ends in a backslash\\', '["ends in a backslash\\'],
      ['{"a": 1,\n}', '{"a": 1\n}'],
      ['', ''],
    ];
    for (const [text, stripped] of cases) expect(stripJsonComments(text), text).toBe(stripped);
  });

  it('knows cheaply whether there is anything to strip', () => {
    for (const text of ['{} // note', '/* a */ []', '[1, 2,]', '{"a": 1,\n}']) {
      expect(mayHaveJsonComments(text), text).toBe(true);
    }
    for (const text of ['{"a": [1, 2]}', '[[[[', '{"a": 1 / 2}', '']) {
      expect(mayHaveJsonComments(text), text).toBe(false);
    }
    // Never a miss that matters: whatever it calls clean is returned as it was.
    for (const text of ['{"a": [1, 2]}', '[[[[', '{"a": 1 / 2}']) {
      expect(stripJsonComments(text)).toBe(text);
    }
  });

  it('counts a delimiter on a very wide line without crawling', () => {
    const wide = `${'a,'.repeat(400_000)}z`;
    const started = performance.now();
    expect(voteDelimiter(`${wide}\n${wide}\n${wide}`)).toEqual({
      delimiter: ',',
      columns: 400_001,
    });
    // Seconds, not the minutes a careless loop takes; generous because test machines are shared.
    expect(performance.now() - started).toBeLessThan(5000);
  });
});
