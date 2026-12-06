import { zipSync, gzipSync, strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { inspectFile, identify } from './logic';
import { readFacts, utcDate } from './metadata';
import { compareExtension, detectType, TYPES } from './signatures';
import { s } from './strings';

const enc = new TextEncoder();

/** Bytes from a mix of numbers and ASCII strings. */
function bytes(...parts: (number | string | number[] | Uint8Array)[]): Uint8Array {
  const out: number[] = [];
  for (const part of parts) {
    if (typeof part === 'number') out.push(part);
    else if (typeof part === 'string') for (const ch of part) out.push(ch.charCodeAt(0));
    else out.push(...part);
  }
  return new Uint8Array(out);
}

const be32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const le32 = (n: number) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
const le16 = (n: number) => [n & 255, (n >>> 8) & 255];
const be16 = (n: number) => [(n >>> 8) & 255, n & 255];

const PNG = bytes(
  [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  be32(13),
  'IHDR',
  be32(640),
  be32(480),
  8,
  6,
  0,
  0,
  0,
  [0, 0, 0, 0],
);

function riff(form: string, ...chunks: Uint8Array[]): Uint8Array {
  const body = bytes(form, ...chunks);
  return bytes('RIFF', le32(body.length), body);
}

function chunk(id: string, data: Uint8Array): Uint8Array {
  return bytes(id, le32(data.length), data, data.length & 1 ? [0] : []);
}

function wav(seconds: number): Uint8Array {
  const rate = 8000;
  const fmt = bytes(le16(1), le16(2), le32(rate), le32(rate * 4), le16(4), le16(16));
  const data = new Uint8Array(rate * 4 * seconds);
  return riff('WAVE', chunk('fmt ', fmt), chunk('data', data));
}

function ftyp(major: string, ...compatible: string[]): Uint8Array {
  return bytes(be32(16 + compatible.length * 4), 'ftyp', major, [0, 0, 0, 0], ...compatible);
}

const detect = (b: Uint8Array, tail?: Uint8Array, complete = false) =>
  detectType(b, tail ?? new Uint8Array(0), complete)?.id ?? null;

describe('detectType: images', () => {
  it('recognises PNG, APNG, JPEG, GIF, BMP, TIFF, ICO', () => {
    expect(detect(PNG)).toBe('png');
    expect(detect(bytes(PNG, be32(8), 'acTL'))).toBe('apng');
    expect(detect(bytes(0xff, 0xd8, 0xff, 0xe0, 0, 16, 'JFIF'))).toBe('jpeg');
    expect(detect(bytes('GIF89a', le16(10), le16(20)))).toBe('gif');
    expect(detect(bytes('GIF87a'))).toBe('gif');
    expect(detect(bytes('BM', le32(100), le32(0), le32(54), le32(40), le32(4), le32(2)))).toBe(
      'bmp',
    );
    expect(detect(bytes('II', 42, 0, le32(8)))).toBe('tiff');
    expect(detect(bytes('MM', 0, 42, be32(8)))).toBe('tiff');
    expect(detect(bytes(0, 0, 1, 0, le16(1), 16, 16))).toBe('ico');
    expect(detect(bytes(0, 0, 2, 0, le16(1)))).toBe('cur');
  });

  it('does not take "BM" text for a bitmap', () => {
    expect(detect(enc.encode('BMW is a car maker, founded in 1916.'), undefined, true)).toBe(
      'text',
    );
  });

  it('tells WebP, WAV and AVI apart inside RIFF', () => {
    expect(detect(riff('WEBP', chunk('VP8 ', new Uint8Array(10))))).toBe('webp');
    expect(detect(wav(1))).toBe('wav');
    expect(detect(riff('AVI ', chunk('LIST', new Uint8Array(4))))).toBe('avi');
  });

  it('reads ISO media brands', () => {
    expect(detect(ftyp('heic', 'mif1', 'heic'))).toBe('heic');
    expect(detect(ftyp('avif', 'mif1', 'avif'))).toBe('avif');
    expect(detect(ftyp('mif1', 'mif1', 'avif'))).toBe('avif');
    expect(detect(ftyp('mif1', 'mif1', 'heic'))).toBe('heic');
    expect(detect(ftyp('mif1', 'mif1'))).toBe('heif');
    expect(detect(ftyp('isom', 'isom', 'avc1'))).toBe('mp4');
    expect(detect(ftyp('M4A ', 'M4A ', 'isom'))).toBe('m4a');
    expect(detect(ftyp('isom', 'M4A '))).toBe('m4a');
    expect(detect(ftyp('qt  ', 'qt  '))).toBe('mov');
    expect(detect(ftyp('3gp5', '3gp5'))).toBe('3gp');
    expect(detect(ftyp('crx ', 'crx '))).toBe('cr3');
  });

  it('recognises JPEG XL in both forms, JPEG 2000, PSD, ICNS', () => {
    expect(detect(bytes(0xff, 0x0a, 1, 2))).toBe('jxl');
    expect(detect(bytes(0, 0, 0, 0x0c, 'JXL ', 0x0d, 0x0a, 0x87, 0x0a))).toBe('jxl');
    expect(detect(bytes(0, 0, 0, 0x0c, 'jP  ', 0x0d, 0x0a, 0x87, 0x0a))).toBe('jp2');
    expect(detect(bytes('8BPS', 0, 1))).toBe('psd');
    expect(detect(bytes('icns', be32(8)))).toBe('icns');
  });
});

describe('detectType: audio and video', () => {
  it('recognises MP3 by ID3 tag or frame header, AAC, FLAC, MIDI, AIFF', () => {
    expect(detect(bytes('ID3', 4, 0, 0, 0, 0, 0, 0))).toBe('mp3');
    expect(detect(bytes(0xff, 0xfb, 0x90, 0x64))).toBe('mp3');
    expect(detect(bytes(0xff, 0xfd, 0x90, 0x64))).toBe('mpa');
    expect(detect(bytes(0xff, 0xf1, 0x50, 0x80))).toBe('aac');
    expect(detect(bytes(0xff, 0xfb, 0xf0, 0x64))).toBeNull();
    expect(detect(bytes('fLaC', 0x80, 0, 0, 34))).toBe('flac');
    expect(detect(bytes('MThd', be32(6), be16(1), be16(2), be16(96)))).toBe('midi');
    expect(detect(bytes('FORM', be32(4), 'AIFF'))).toBe('aiff');
  });

  it('names the codec inside Ogg', () => {
    expect(detect(bytes('OggS', 0, 2, new Uint8Array(22), 'OpusHead'))).toBe('opus');
    expect(detect(bytes('OggS', 0, 2, new Uint8Array(23), 'vorbis'))).toBe('vorbis');
    expect(detect(bytes('OggS', 0, 2, new Uint8Array(23), 'theora'))).toBe('theora');
    expect(detect(bytes('OggS', 0, 2))).toBe('ogg');
  });

  it('tells WebM from other Matroska files', () => {
    expect(detect(bytes(0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x82, 0x84, 'webm'))).toBe('webm');
    expect(detect(bytes(0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x82, 0x88, 'matroska'))).toBe('mkv');
    expect(detect(bytes('FLV', 1, 5))).toBe('flv');
    expect(detect(bytes(0, 0, 1, 0xba, 0x44))).toBe('mpegps');
  });
});

describe('detectType: documents, archives and containers', () => {
  it('recognises PDF, PostScript, RTF and OLE files', () => {
    expect(detect(enc.encode('%PDF-1.7\n'))).toBe('pdf');
    expect(detect(enc.encode('%!PS-Adobe-3.0'))).toBe('postscript');
    expect(detect(enc.encode('{\\rtf1\\ansi'))).toBe('rtf');
    expect(detect(bytes([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))).toBe('ole');
  });

  it('tells ZIP-based formats apart by the names they store', () => {
    const zipOf = (files: Record<string, Uint8Array>) => zipSync(files, { level: 0 });
    expect(detect(zipOf({ 'a.txt': strToU8('hi') }))).toBe('zip');
    const docx = zipOf({
      '[Content_Types].xml': strToU8('<Types/>'),
      'word/document.xml': strToU8('<w/>'),
    });
    expect(detect(docx, docx)).toBe('docx');
    const xlsx = zipOf({
      '[Content_Types].xml': strToU8('<T/>'),
      'xl/workbook.xml': strToU8('<x/>'),
    });
    expect(detect(xlsx, xlsx)).toBe('xlsx');
    const pptx = zipOf({ '[Content_Types].xml': strToU8('<T/>'), 'ppt/p.xml': strToU8('<p/>') });
    expect(detect(pptx, pptx)).toBe('pptx');
    const epub = zipOf({
      mimetype: strToU8('application/epub+zip'),
      'OEBPS/a.xhtml': strToU8('x'),
    });
    expect(detect(epub)).toBe('epub');
    const odt = zipOf({ mimetype: strToU8('application/vnd.oasis.opendocument.text') });
    expect(detect(odt)).toBe('odt');
    const ods = zipOf({ mimetype: strToU8('application/vnd.oasis.opendocument.spreadsheet') });
    expect(detect(ods)).toBe('ods');
    const jar = zipOf({ 'META-INF/MANIFEST.MF': strToU8('Manifest-Version: 1.0') });
    expect(detect(jar, jar)).toBe('jar');
    const apk = zipOf({ 'AndroidManifest.xml': strToU8('x'), 'classes.dex': strToU8('dex') });
    expect(detect(apk, apk)).toBe('apk');
  });

  it('finds Office names in the central directory when they are not in the head', () => {
    const docx = zipSync(
      {
        '[Content_Types].xml': strToU8('<T/>'),
        'docProps/app.xml': strToU8('x'),
        'word/document.xml': strToU8('<w/>'),
      },
      { level: 0 },
    );
    const head = docx.subarray(0, 40);
    expect(detect(head)).toBe('zip');
    expect(detect(head, docx.subarray(docx.length - 200))).toBe('docx');
  });

  it('recognises compressed and packed archives', () => {
    expect(detect(gzipSync(strToU8('hello')))).toBe('gzip');
    expect(detect(bytes('BZh91AY&SY'))).toBe('bzip2');
    expect(detect(bytes('BZh0'))).not.toBe('bzip2');
    expect(detect(bytes(0xfd, '7zXZ', 0))).toBe('xz');
    expect(detect(bytes(0x28, 0xb5, 0x2f, 0xfd))).toBe('zstd');
    expect(detect(bytes(0x04, 0x22, 0x4d, 0x18))).toBe('lz4');
    expect(detect(bytes('7z', 0xbc, 0xaf, 0x27, 0x1c))).toBe('7z');
    expect(detect(bytes('Rar!', 0x1a, 0x07, 0x00))).toBe('rar');
    expect(detect(bytes('Rar!', 0x1a, 0x07, 0x01, 0x00))).toBe('rar');
    expect(detect(bytes('MSCF', 0, 0, 0, 0))).toBe('cab');
    expect(detect(enc.encode('!<arch>\ndebian-binary   '))).toBe('deb');
    expect(detect(enc.encode('!<arch>\nfoo.o/'))).toBe('ar');
    const tar = new Uint8Array(512);
    tar.set(enc.encode('file.txt'), 0);
    tar.set(enc.encode('ustar'), 257);
    expect(detect(tar)).toBe('tar');
    const iso = new Uint8Array(0x8010);
    iso.set(enc.encode('CD001'), 0x8001);
    expect(detect(iso)).toBe('iso');
  });
});

describe('detectType: fonts, programs and data', () => {
  it('recognises font formats', () => {
    expect(detect(bytes('wOFF', 0, 1, 0, 0))).toBe('woff');
    expect(detect(bytes('wOF2', 0, 1, 0, 0))).toBe('woff2');
    expect(detect(bytes(0, 1, 0, 0, 0, 12, 0, 128, 0, 3, 0, 32))).toBe('ttf');
    expect(detect(bytes('OTTO', 0, 10, 0, 128, 0, 3, 0, 32))).toBe('otf');
    expect(detect(bytes('ttcf', 0, 1, 0, 0))).toBe('ttc');
  });

  it('recognises executables and separates PE from plain DOS', () => {
    const pe = new Uint8Array(0x100);
    pe.set(enc.encode('MZ'), 0);
    pe.set(le32(0x80), 0x3c);
    pe.set(bytes('PE', 0, 0, le16(0x8664)), 0x80);
    expect(detect(pe)).toBe('pe');
    expect(detect(bytes('MZ', new Uint8Array(0x40)))).toBe('dos');
    expect(detect(bytes(0x7f, 'ELF', 2, 1, 1))).toBe('elf');
    expect(detect(bytes(0xcf, 0xfa, 0xed, 0xfe, 7, 0, 0, 1))).toBe('macho');
    expect(detect(bytes(0xca, 0xfe, 0xba, 0xbe, be32(2)))).toBe('macho-fat');
    expect(detect(bytes(0xca, 0xfe, 0xba, 0xbe, be16(0), be16(65)))).toBe('class');
    expect(detect(bytes(0, 'asm', 1, 0, 0, 0))).toBe('wasm');
    expect(detect(enc.encode('dex\n035\0'))).toBe('dex');
  });

  it('recognises SQLite, SWF and captures', () => {
    expect(detect(enc.encode('SQLite format 3\0'))).toBe('sqlite');
    expect(detect(bytes('FWS', 10))).toBe('swf');
    expect(detect(bytes(0xd4, 0xc3, 0xb2, 0xa1))).toBe('pcap');
    expect(detect(bytes(0x0a, 0x0d, 0x0d, 0x0a))).toBe('pcapng');
  });
});

describe('detectType: text', () => {
  const text = (value: string, complete = true) => detect(enc.encode(value), undefined, complete);

  it('recognises JSON, XML, SVG, HTML and scripts', () => {
    expect(text('  {"a": [1, 2, "ü"]}\n')).toBe('json');
    expect(text('[1,2')).toBe('text');
    expect(text('{"a": 1', false)).toBe('text');
    expect(text('<?xml version="1.0"?><root/>')).toBe('xml');
    expect(text('<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg"/>')).toBe('svg');
    expect(text('<svg viewBox="0 0 1 1"></svg>')).toBe('svg');
    expect(text('<!DOCTYPE html><html></html>')).toBe('html');
    expect(text('#!/usr/bin/env python3\nprint(1)')).toBe('script');
  });

  it('accepts Unicode text, and text cut in the middle of a character', () => {
    expect(text('Grüße, 日本語, emoji 😀 and Ελληνικά')).toBe('text');
    const cut = enc.encode('abc 😀').subarray(0, 6);
    expect(detect(cut, undefined, false)).toBe('text');
    expect(detect(cut, undefined, true)).toBeNull();
  });

  it('recognises byte order marks', () => {
    expect(detect(bytes(0xef, 0xbb, 0xbf, 'hello'), undefined, true)).toBe('text-bom');
    expect(detect(bytes(0xff, 0xfe, 'h', 0, 'i', 0))).toBe('text-utf16');
    expect(detect(bytes(0xfe, 0xff, 0, 'h'))).toBe('text-utf16');
  });

  it('does not call binary noise text', () => {
    expect(detect(bytes(1, 2, 3, 4, 5, 6, 7, 8, 0, 0))).toBeNull();
    expect(detect(bytes(0xc3, 0x28, 0xa0, 0xa1), undefined, true)).toBeNull();
    expect(detect(new Uint8Array(0))).toBeNull();
  });
});

describe('compareExtension', () => {
  it('matches, relates, and flags mismatches', () => {
    expect(compareExtension('png', TYPES.png)).toBe('match');
    expect(compareExtension('jpg', TYPES.png)).toBe('mismatch');
    expect(compareExtension('docx', TYPES.zip)).toBe('related');
    expect(compareExtension('zip', TYPES.docx)).toBe('related');
    expect(compareExtension('mov', TYPES.mp4)).toBe('related');
    expect(compareExtension('', TYPES.png)).toBe('noExtension');
    expect(compareExtension('png', null)).toBe('unknown');
  });

  it('treats text under a text extension as a match and under a binary one as a mismatch', () => {
    expect(compareExtension('csv', TYPES.textUtf8)).toBe('match');
    expect(compareExtension('pdf', TYPES.textUtf8)).toBe('mismatch');
    expect(compareExtension('txt', TYPES.json)).toBe('related');
    expect(compareExtension('weird', TYPES.textUtf8)).toBe('related');
  });
});

describe('readFacts', () => {
  const facts = (b: Uint8Array, tail = b, size = b.length) => {
    const type = detectType(b, tail, true);
    if (!type) throw new Error('not detected');
    return Object.fromEntries(readFacts(type, b, tail, size).map((f) => [f.label, f.value]));
  };

  it('reads PNG dimensions and color type', () => {
    expect(facts(PNG)).toMatchObject({
      [s.dimensions]: '640 × 480 px',
      [s.bitDepth]: '8-bit',
      [s.colorType]: s.rgba,
      [s.interlaced]: s.no,
    });
  });

  it('reads JPEG dimensions past an EXIF block', () => {
    const exif = bytes(0xff, 0xe1, be16(10), 'Exif', 0, 0, 1, 2);
    const sof = bytes(0xff, 0xc2, be16(17), 8, be16(1080), be16(1920), 3);
    const jpeg = bytes(0xff, 0xd8, exif, sof, new Uint8Array(12));
    expect(facts(jpeg)).toMatchObject({
      [s.dimensions]: '1,920 × 1,080 px',
      [s.progressive]: s.yes,
      [s.exif]: s.yes,
      [s.components]: '3',
    });
  });

  it('reads GIF, BMP (top-down) and WebP dimensions', () => {
    expect(facts(bytes('GIF89a', le16(10), le16(20), 0, 0, 0))[s.dimensions]).toBe('10 × 20 px');
    const bmp = bytes(
      'BM',
      le32(100),
      le32(0),
      le32(54),
      le32(40),
      le32(4),
      le32(-2 >>> 0),
      le16(1),
      le16(24),
    );
    expect(facts(bmp)).toMatchObject({
      [s.dimensions]: '4 × 2 px',
      [s.bitDepth]: s.bitsPerPixel(24),
    });
    const vp8x = riff(
      'WEBP',
      chunk('VP8X', bytes(0x12, 0, 0, 0, le32(399).slice(0, 3), le32(299).slice(0, 3))),
    );
    expect(facts(vp8x)).toMatchObject({
      [s.dimensions]: '400 × 300 px',
      [s.animated]: s.yes,
      [s.alpha]: s.yes,
    });
    // VP8L: 14-bit width-1 and height-1 packed after the 0x2f signature byte.
    const w = 99;
    const h = 49;
    const packed = w | (h << 14);
    const vp8l = riff('WEBP', chunk('VP8L', bytes(0x2f, le32(packed))));
    expect(facts(vp8l)).toMatchObject({
      [s.dimensions]: '100 × 50 px',
      [s.compression]: s.lossless,
    });
  });

  it('reads WAV format and duration', () => {
    expect(facts(wav(2))).toMatchObject({
      [s.channels]: '2',
      [s.sampleRate]: '8,000 Hz',
      [s.bitDepth]: '16-bit',
      [s.duration]: '2 s',
      [s.encoding]: s.pcm,
    });
  });

  it('reads FLAC stream info', () => {
    // 44100 Hz, 2 channels, 16 bits, 441000 samples (10 s).
    const info = new Uint8Array(34);
    const rate = 44100;
    info[10] = (rate >> 12) & 0xff;
    info[11] = (rate >> 4) & 0xff;
    info[12] = ((rate & 0x0f) << 4) | ((2 - 1) << 1) | ((16 - 1) >> 4);
    info[13] = ((16 - 1) & 0x0f) << 4;
    info.set(be32(441000), 14);
    expect(facts(bytes('fLaC', 0x80, 0, 0, 34, info))).toMatchObject({
      [s.sampleRate]: '44,100 Hz',
      [s.channels]: '2',
      [s.bitDepth]: '16-bit',
      [s.duration]: '10 s',
    });
  });

  it('reads ZIP entries from the end record, and says when it is missing', () => {
    const z = zipSync({ 'a.txt': strToU8('a'), 'b.txt': strToU8('b'), 'c/d.txt': strToU8('d') });
    expect(facts(z)[s.entries]).toBe('3');
    expect(facts(z, z.subarray(0, 30))[s.entries]).toBe(s.noDirectory);
  });

  it('reads PDF version and encryption', () => {
    const plain = enc.encode('%PDF-1.4\n1 0 obj\n%%EOF');
    expect(facts(plain)).toMatchObject({ [s.version]: '1.4', [s.encrypted]: s.notFoundInTrailer });
    const locked = enc.encode('%PDF-2.0\ntrailer << /Encrypt 5 0 R >>\n%%EOF');
    expect(facts(locked)).toMatchObject({ [s.version]: '2.0', [s.encrypted]: s.yes });
  });

  it('reads ELF, PE, gzip, SQLite, class and ISO brand details', () => {
    const elf = bytes(0x7f, 'ELF', 2, 1, 1, new Uint8Array(9), le16(3), le16(0x3e));
    expect(facts(elf)).toMatchObject({
      [s.wordSize]: s.bit64,
      [s.byteOrder]: s.littleEndian,
      [s.objectType]: s.sharedObject,
      [s.architecture]: 'x86-64',
    });
    const pe = new Uint8Array(0x100);
    pe.set(enc.encode('MZ'), 0);
    pe.set(le32(0x80), 0x3c);
    pe.set(bytes('PE', 0, 0, le16(0xaa64)), 0x80);
    pe.set(le16(0x2022), 0x80 + 22);
    expect(facts(pe)).toMatchObject({ [s.architecture]: 'ARM64', [s.objectType]: s.library });
    const gz = bytes(0x1f, 0x8b, 8, 0x08, le32(1_700_000_000), 0, 3, 'report.csv', 0, 1, 2);
    expect(facts(gz)).toMatchObject({
      [s.originalName]: 'report.csv',
      [s.storedDate]: '2023-11-14 22:13:20 UTC',
    });
    const db = new Uint8Array(100);
    db.set(enc.encode('SQLite format 3\0'), 0);
    db.set(be16(1), 16);
    db.set(be32(12), 28);
    db.set(be32(1), 56);
    expect(facts(db)).toMatchObject({
      [s.pageSize]: '64 KB',
      [s.pages]: '12',
      [s.textEncoding]: 'UTF-8',
    });
    expect(facts(bytes(0xca, 0xfe, 0xba, 0xbe, be16(0), be16(65)))).toMatchObject({
      [s.version]: '65.0',
      [s.javaRelease]: '21',
    });
    expect(facts(ftyp('isom', 'isom', 'avc1', 'mp41'))).toMatchObject({
      [s.majorBrand]: 'isom',
      [s.compatibleBrands]: 'isom, avc1, mp41',
    });
  });

  it('does not throw on headers cut short', () => {
    for (const type of Object.values(TYPES)) {
      expect(() => readFacts(type, new Uint8Array(3), new Uint8Array(0), 3)).not.toThrow();
    }
  });
});

describe('inspectFile', () => {
  const file = (name: string, size: number, lastModified = Date.UTC(2026, 0, 31, 14, 5)) => ({
    name,
    size,
    lastModified,
    browserType: '',
  });

  it('confirms a matching extension with a full report', () => {
    const r = inspectFile(file('photo.PNG', PNG.length), PNG, PNG, { view: 'full' });
    expect(r.summary).toEqual({ tone: 'ok', text: s.verdictMatch('PNG', 'png') });
    expect(r.sections.map((x) => ('title' in x ? x.title : undefined))).toEqual([
      s.identification,
      s.fileSection,
      s.details,
      s.headerBytes(PNG.length),
    ]);
    const fileRows = r.sections[1];
    expect(fileRows?.kind === 'rows' && fileRows.rows.map((x) => x.value)).toEqual([
      'photo.PNG',
      s.sizeValue('33 B', '33'),
      '2026-01-31 14:05:00 UTC',
    ]);
    const dump = r.sections[3];
    expect(dump?.kind === 'code' && dump.text.startsWith('00000000  89 50 4e 47')).toBe(true);
  });

  it('warns when the extension does not match the content', () => {
    const r = inspectFile(file('invoice.pdf', PNG.length), PNG, PNG, { view: 'type' });
    expect(r.summary).toEqual({ tone: 'warn', text: s.verdictMismatch('PNG', 'pdf') });
    expect(r.sections.map((x) => ('title' in x ? x.title : undefined))).toEqual([
      s.identification,
      s.signatureBytes,
    ]);
  });

  it('handles no extension, unknown content, empty files and a missing date', () => {
    expect(inspectFile(file('README', PNG.length), PNG, PNG, { view: 'type' }).summary?.text).toBe(
      s.verdictNoExtension('PNG'),
    );
    const noise = bytes(1, 2, 3, 0, 9);
    const unknown = inspectFile(file('x.bin', 5, 0), noise, noise, { view: 'full' });
    expect(unknown.summary).toEqual({ tone: 'neutral', text: s.verdictUnknown });
    const rows = unknown.sections[1];
    expect(rows?.kind === 'rows' && rows.rows[2]?.value).toBe(s.lastModifiedUnknown);
    expect(
      inspectFile(file('empty.txt', 0), new Uint8Array(0), new Uint8Array(0), { view: 'full' })
        .summary?.text,
    ).toBe(s.emptyFile);
  });

  it('identifies a large file from its two ends only', () => {
    const z = zipSync(
      { '[Content_Types].xml': strToU8('<T/>'), 'xl/sheet.xml': strToU8('x') },
      { level: 0 },
    );
    const id = identify(
      'budget.xlsx',
      z.subarray(0, 30),
      z.subarray(z.length - 120),
      5 * 1024 ** 3,
    );
    expect(id.detected?.id).toBe('xlsx');
    expect(id.verdict).toBe('match');
  });
});

describe('utcDate', () => {
  it('formats in UTC and survives nonsense', () => {
    expect(utcDate(0)).toBe('1970-01-01 00:00:00 UTC');
    expect(utcDate(Number.NaN)).toBe(s.unknownValue);
  });
});

describe('detectType: text that starts like a font signature', () => {
  const text = (value: string) => detect(enc.encode(value), undefined, true);

  it('does not call text that starts with "true" a TrueType font', () => {
    expect(text('true,false,true\nfalse,true,false\n')).toBe('text');
    expect(text('true story: notes from the trip\n')).toBe('text');
  });

  it('still recognises a classic Mac TrueType font', () => {
    expect(detect(bytes('true', 0, 12, 0, 128, 0, 3, 0, 32))).toBe('ttf');
  });
});

describe('detectType: long JSON', () => {
  it('recognises a complete JSON file longer than 16 KB', () => {
    const items = Array.from({ length: 2000 }, (_, i) => ({ id: i, name: `item ${i}` }));
    const big = JSON.stringify({ items });
    expect(big.length).toBeGreaterThan(16384);
    expect(detect(enc.encode(big), undefined, true)).toBe('json');
  });
});
