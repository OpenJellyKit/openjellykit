import { code } from '@/lib/strings';
import { formatBytes, formatNumber } from '@/lib/format';
import { indexOfBytes, type Detected } from './signatures';
import { s } from './strings';

/** One fact read from inside the file. */
export type Fact = { label: string; value: string };

const u16be = (b: Uint8Array, o: number) => (((b[o] ?? 0) << 8) | (b[o + 1] ?? 0)) >>> 0;
const u16le = (b: Uint8Array, o: number) => ((b[o] ?? 0) | ((b[o + 1] ?? 0) << 8)) >>> 0;
const u24le = (b: Uint8Array, o: number) =>
  ((b[o] ?? 0) | ((b[o + 1] ?? 0) << 8) | ((b[o + 2] ?? 0) << 16)) >>> 0;
const u32be = (b: Uint8Array, o: number) =>
  (((b[o] ?? 0) << 24) | ((b[o + 1] ?? 0) << 16) | ((b[o + 2] ?? 0) << 8) | (b[o + 3] ?? 0)) >>> 0;
const u32le = (b: Uint8Array, o: number) =>
  ((b[o] ?? 0) | ((b[o + 1] ?? 0) << 8) | ((b[o + 2] ?? 0) << 16) | ((b[o + 3] ?? 0) << 24)) >>> 0;
const i32le = (b: Uint8Array, o: number) => u32le(b, o) | 0;

function ascii(b: Uint8Array, start: number, end: number): string {
  let out = '';
  for (let i = start; i < Math.min(end, b.length); i++) out += String.fromCharCode(b[i] ?? 0);
  return out;
}

function has(b: Uint8Array, length: number): boolean {
  return b.length >= length;
}

function dims(width: number, height: number): Fact {
  return { label: s.dimensions, value: s.pixels(formatNumber(width, 0), formatNumber(height, 0)) };
}

function seconds(value: number): string {
  return s.seconds(formatNumber(value, value < 10 ? 2 : 1));
}

function png(b: Uint8Array): Fact[] {
  if (!has(b, 29)) return [];
  const colorTypes: Record<number, string> = {
    0: s.grayscale,
    2: s.rgb,
    3: s.indexed,
    4: s.grayscaleAlpha,
    6: s.rgba,
  };
  return [
    dims(u32be(b, 16), u32be(b, 20)),
    { label: s.bitDepth, value: s.bits(b[24] ?? 0) },
    { label: s.colorType, value: colorTypes[b[25] ?? -1] ?? s.unknownValue },
    { label: s.interlaced, value: b[28] === 1 ? s.yes : s.no },
  ];
}

function jpeg(b: Uint8Array): Fact[] {
  const facts: Fact[] = [];
  let exif = false;
  let o = 2;
  while (o + 4 <= b.length) {
    if (b[o] !== 0xff) break;
    const marker = b[o + 1] ?? 0;
    if (marker === 0xff) {
      o += 1;
      continue;
    }
    if (marker === 0xd9 || marker === 0xda) break;
    const length = u16be(b, o + 2);
    if (marker === 0xe1 && ascii(b, o + 4, o + 8) === 'Exif') exif = true;
    const isSof = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isSof && o + 10 <= b.length) {
      facts.push(dims(u16be(b, o + 7), u16be(b, o + 5)));
      facts.push({ label: s.components, value: formatNumber(b[o + 9] ?? 0, 0) });
      facts.push({ label: s.progressive, value: marker === 0xc2 ? s.yes : s.no });
      break;
    }
    if (length < 2) break;
    o += 2 + length;
  }
  facts.push({ label: s.exif, value: exif ? s.yes : s.notFoundInHeader });
  return facts;
}

function gif(b: Uint8Array): Fact[] {
  if (!has(b, 10)) return [];
  return [dims(u16le(b, 6), u16le(b, 8)), { label: s.version, value: ascii(b, 3, 6) }];
}

function bmp(b: Uint8Array): Fact[] {
  if (!has(b, 30)) return [];
  return [
    dims(Math.abs(i32le(b, 18)), Math.abs(i32le(b, 22))),
    { label: s.bitDepth, value: s.bitsPerPixel(u16le(b, 28)) },
  ];
}

function webp(b: Uint8Array): Fact[] {
  const chunk = ascii(b, 12, 16);
  if (chunk === 'VP8 ' && has(b, 30)) {
    return [
      dims(u16le(b, 26) & 0x3fff, u16le(b, 28) & 0x3fff),
      { label: s.compression, value: s.lossy },
    ];
  }
  if (chunk === 'VP8L' && has(b, 25)) {
    const b1 = b[21] ?? 0;
    const b2 = b[22] ?? 0;
    const b3 = b[23] ?? 0;
    const b4 = b[24] ?? 0;
    const width = 1 + (((b2 & 0x3f) << 8) | b1);
    const height = 1 + (((b4 & 0x0f) << 10) | (b3 << 2) | ((b2 & 0xc0) >> 6));
    return [dims(width, height), { label: s.compression, value: s.lossless }];
  }
  if (chunk === 'VP8X' && has(b, 30)) {
    const flags = b[20] ?? 0;
    return [
      dims(1 + u24le(b, 24), 1 + u24le(b, 27)),
      { label: s.animated, value: flags & 0x02 ? s.yes : s.no },
      { label: s.alpha, value: flags & 0x10 ? s.yes : s.no },
    ];
  }
  return [];
}

function pdf(head: Uint8Array, tail: Uint8Array): Fact[] {
  const version = ascii(head, 5, 8);
  const facts: Fact[] = [];
  if (/^\d\.\d$/.test(version)) facts.push({ label: s.version, value: version });
  const encrypted =
    indexOfBytes(tail, code`/Encrypt`) >= 0 || indexOfBytes(head, code`/Encrypt`) >= 0;
  facts.push({ label: s.encrypted, value: encrypted ? s.yes : s.notFoundInTrailer });
  facts.push({
    label: s.linearized,
    value: indexOfBytes(head.subarray(0, 1024), code`/Linearized`) >= 0 ? s.yes : s.no,
  });
  return facts;
}

function zip(tail: Uint8Array): Fact[] {
  // The end-of-central-directory record is the last thing in a ZIP, before an optional comment.
  for (let o = tail.length - 22; o >= 0 && o >= tail.length - 22 - 0xffff; o--) {
    if (tail[o] === 0x50 && tail[o + 1] === 0x4b && tail[o + 2] === 0x05 && tail[o + 3] === 0x06) {
      const entries = u16le(tail, o + 10);
      const comment = u16le(tail, o + 20);
      const facts: Fact[] = [
        {
          label: s.entries,
          value: entries === 0xffff ? s.zip64Entries : formatNumber(entries, 0),
        },
        { label: s.directorySize, value: formatBytes(u32le(tail, o + 12)) },
      ];
      if (comment > 0) facts.push({ label: s.comment, value: s.commentBytes(comment) });
      return facts;
    }
  }
  return [{ label: s.entries, value: s.noDirectory }];
}

function wav(b: Uint8Array, size: number): Fact[] {
  let o = 12;
  let rate = 0;
  let channels = 0;
  let bits = 0;
  let format = 0;
  const facts: Fact[] = [];
  while (o + 8 <= b.length) {
    const id = ascii(b, o, o + 4);
    const length = u32le(b, o + 4);
    if (id === 'fmt ' && o + 24 <= b.length) {
      format = u16le(b, o + 8);
      channels = u16le(b, o + 10);
      rate = u32le(b, o + 12);
      bits = u16le(b, o + 22);
      facts.push({
        label: s.encoding,
        value: format === 1 ? s.pcm : format === 3 ? s.floatPcm : s.formatCode(format),
      });
      facts.push({ label: s.channels, value: formatNumber(channels, 0) });
      facts.push({ label: s.sampleRate, value: s.hertz(formatNumber(rate, 0)) });
      facts.push({ label: s.bitDepth, value: s.bits(bits) });
    }
    if (id === 'data') {
      const bytesPerSecond = (rate * channels * bits) / 8;
      const dataBytes = Math.min(length, Math.max(0, size - o - 8));
      if (bytesPerSecond > 0)
        facts.push({ label: s.duration, value: seconds(dataBytes / bytesPerSecond) });
      break;
    }
    o += 8 + length + (length & 1);
  }
  return facts;
}

function flac(b: Uint8Array): Fact[] {
  if (!has(b, 26) || (b[4] ?? 0) & 0x7f) return [];
  const d = 8;
  const rate = ((b[d + 10] ?? 0) << 12) | ((b[d + 11] ?? 0) << 4) | ((b[d + 12] ?? 0) >> 4);
  const channels = (((b[d + 12] ?? 0) >> 1) & 7) + 1;
  const bits = ((((b[d + 12] ?? 0) & 1) << 4) | ((b[d + 13] ?? 0) >> 4)) + 1;
  const samples = ((b[d + 13] ?? 0) & 0x0f) * 2 ** 32 + u32be(b, d + 14);
  const facts: Fact[] = [
    { label: s.channels, value: formatNumber(channels, 0) },
    { label: s.sampleRate, value: s.hertz(formatNumber(rate, 0)) },
    { label: s.bitDepth, value: s.bits(bits) },
  ];
  if (rate > 0 && samples > 0) facts.push({ label: s.duration, value: seconds(samples / rate) });
  return facts;
}

const ELF_MACHINES: Record<number, string> = {
  0x03: 'x86',
  0x08: 'MIPS',
  0x14: code`PowerPC`,
  0x15: code`PowerPC 64`,
  0x28: 'ARM',
  0x3e: 'x86-64',
  0xb7: code`AArch64`,
  0xf3: 'RISC-V',
};

function elf(b: Uint8Array): Fact[] {
  if (!has(b, 20)) return [];
  const little = b[5] !== 2;
  const type = little ? u16le(b, 16) : u16be(b, 16);
  const machine = little ? u16le(b, 18) : u16be(b, 18);
  const types: Record<number, string> = {
    1: s.relocatable,
    2: s.executable,
    3: s.sharedObject,
    4: s.coreDump,
  };
  return [
    { label: s.wordSize, value: b[4] === 2 ? s.bit64 : s.bit32 },
    { label: s.byteOrder, value: little ? s.littleEndian : s.bigEndian },
    { label: s.objectType, value: types[type] ?? s.unknownValue },
    { label: s.architecture, value: ELF_MACHINES[machine] ?? s.machineCode(machine) },
  ];
}

const PE_MACHINES: Record<number, string> = {
  0x014c: 'x86',
  0x8664: 'x86-64',
  0xaa64: 'ARM64',
  0x01c0: 'ARM',
  0x01c4: code`ARMv7`,
};

function pe(b: Uint8Array): Fact[] {
  const o = u32le(b, 0x3c);
  if (o + 24 > b.length) return [];
  const machine = u16le(b, o + 4);
  const characteristics = u16le(b, o + 22);
  return [
    { label: s.architecture, value: PE_MACHINES[machine] ?? s.machineCode(machine) },
    { label: s.objectType, value: characteristics & 0x2000 ? s.library : s.executable },
  ];
}

function gzip(b: Uint8Array): Fact[] {
  if (!has(b, 10)) return [];
  const flags = b[3] ?? 0;
  const mtime = u32le(b, 4);
  const facts: Fact[] = [];
  if (mtime > 0) facts.push({ label: s.storedDate, value: utcDate(mtime * 1000) });
  if (flags & 0x08) {
    let o = 10;
    if (flags & 0x04) o += 2 + u16le(b, 10);
    const end = b.indexOf(0, o);
    if (end > o) {
      facts.push({
        label: s.originalName,
        value: new TextDecoder('latin1').decode(b.subarray(o, Math.min(end, o + 255))),
      });
    }
  }
  return facts;
}

function sqlite(b: Uint8Array): Fact[] {
  if (!has(b, 60)) return [];
  const raw = u16be(b, 16);
  const pageSize = raw === 1 ? 65536 : raw;
  const encodings: Record<number, string> = { 1: 'UTF-8', 2: 'UTF-16LE', 3: 'UTF-16BE' };
  return [
    { label: s.pageSize, value: formatBytes(pageSize) },
    { label: s.pages, value: formatNumber(u32be(b, 28), 0) },
    { label: s.textEncoding, value: encodings[u32be(b, 56)] ?? s.unknownValue },
  ];
}

function isoBrands(b: Uint8Array): Fact[] {
  const size = Math.min(u32be(b, 0), b.length, 256);
  const brands: string[] = [];
  for (let o = 16; o + 4 <= size; o += 4) brands.push(ascii(b, o, o + 4).trim());
  return [
    { label: s.majorBrand, value: ascii(b, 8, 12).trim() },
    { label: s.compatibleBrands, value: brands.filter(Boolean).join(', ') || s.none },
  ];
}

function javaClass(b: Uint8Array): Fact[] {
  const minor = u16be(b, 4);
  const major = u16be(b, 6);
  const facts: Fact[] = [{ label: s.version, value: s.classVersion(major, minor) }];
  if (major >= 49) facts.push({ label: s.javaRelease, value: String(major - 44) });
  return facts;
}

function id3(b: Uint8Array): Fact[] {
  if (b[0] !== 0x49 || b[1] !== 0x44 || b[2] !== 0x33) return [];
  return [{ label: s.tag, value: s.id3(b[3] ?? 0) }];
}

/** A date as "2026-01-31 14:05:00 UTC". */
export function utcDate(ms: number): string {
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return s.unknownValue;
  return s.utc(date.toISOString().slice(0, 19).replace('T', ' '));
}

/** Facts read from the file's own structure, for the formats that have readers. */
export function readFacts(
  type: Detected,
  head: Uint8Array,
  tail: Uint8Array,
  size: number,
): Fact[] {
  switch (type.id) {
    case 'png':
    case 'apng':
      return png(head);
    case 'jpeg':
      return jpeg(head);
    case 'gif':
      return gif(head);
    case 'bmp':
      return bmp(head);
    case 'webp':
      return webp(head);
    case 'pdf':
      return pdf(head, tail);
    case 'zip':
    case 'docx':
    case 'xlsx':
    case 'pptx':
    case 'odt':
    case 'ods':
    case 'odp':
    case 'odg':
    case 'epub':
    case 'jar':
    case 'apk':
      return zip(tail);
    case 'wav':
      return wav(head, size);
    case 'flac':
      return flac(head);
    case 'elf':
      return elf(head);
    case 'pe':
      return pe(head);
    case 'gzip':
      return gzip(head);
    case 'sqlite':
      return sqlite(head);
    case 'class':
      return javaClass(head);
    case 'mp3':
      return id3(head);
    case 'mp4':
    case 'm4a':
    case 'm4v':
    case 'mov':
    case '3gp':
    case 'heic':
    case 'heif':
    case 'avif':
    case 'cr3':
      return isoBrands(head);
    default:
      return [];
  }
}
