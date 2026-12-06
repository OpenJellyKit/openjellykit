import type piexifModule from 'piexifjs';
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import { s } from './strings';

/**
 * EXIF editing for JPEG files. The file is split into its segments here; only the EXIF segment
 * (APP1, "Exif\0\0") is ever replaced, inserted or removed, so every other byte of the file, the
 * compressed picture included, is copied unchanged. piexifjs reads and writes the EXIF block
 * itself, after this code has checked the block's structure, because piexifjs trusts every count
 * and offset it is given.
 */

/** The text fields this tool edits. */
export const FIELD_KEYS = [
  'dateTaken',
  'make',
  'model',
  'artist',
  'copyright',
  'description',
] as const;
export type TextField = (typeof FIELD_KEYS)[number];

export type Location = { latitude: string; longitude: string };

/** What the photo says now, as text for the form ('' where the photo has no such field). */
export type ExifFields = Record<TextField, string> & Location;

export type JpegInfo = {
  /** The file holds an EXIF segment. */
  hasExif: boolean;
  /** The EXIF segment is there but its structure is broken, so nothing of it can be read. */
  damaged: boolean;
  fields: ExifFields;
  /** Which fields the photo holds (a field may be held yet empty, or unreadable as text). */
  present: Record<TextField | 'location', boolean>;
  /** The EXIF Orientation value (1 to 8), which this tool leaves as it is. */
  orientation: number | null;
  /** Bytes of the EXIF segment. */
  exifBytes: number;
  /** Fields in the block that this tool cannot carry over when it rewrites the block. */
  unknownTags: number;
  hasThumbnail: boolean;
  /** No end-of-image marker after the picture data: the file was probably cut short. */
  truncated: boolean;
  /** An XMP segment, which this tool does not change, records a GPS position too. */
  xmpLocation: boolean;
};

/** A field set to new text, or null to remove it. Fields left out are kept as they are. */
export type Changes = Partial<Record<TextField, string | null>> & {
  location?: Location | null;
};

export type WriteOptions =
  { mode: 'edit'; changes: Changes } | { mode: 'remove-all'; keepOrientation: boolean };

export type WriteResult = {
  bytes: Uint8Array<ArrayBuffer>;
  /** The EXIF segment's size afterwards; 0 when there is none. */
  exifBytes: number;
  /** A damaged thumbnail inside the block could not be carried over and was left out. */
  thumbnailDropped: boolean;
};

/** Longest text this tool writes into one field, in UTF-8 bytes. */
export const MAX_TEXT_BYTES = 2000;
/** The most an APP1 segment can carry: 65,535 minus the two length bytes. */
const MAX_SEGMENT_PAYLOAD = 65533;

// Tag numbers (EXIF 2.32). 0th IFD:
const DESCRIPTION = 270;
const MAKE = 271;
const MODEL = 272;
const ORIENTATION = 274;
const ARTIST = 315;
const COPYRIGHT = 33432;
const EXIF_POINTER = 34665;
const GPS_POINTER = 34853;
// Exif IFD:
const DATE_ORIGINAL = 36867;
const OFFSET_TIME = 36880;
const OFFSET_TIME_ORIGINAL = 36881;
const OFFSET_TIME_DIGITIZED = 36882;
const SUBSEC_ORIGINAL = 37521;
const INTEROP_POINTER = 40965;
// GPS IFD:
const GPS_VERSION = 0;
const LAT_REF = 1;
const LAT = 2;
const LON_REF = 3;
const LON = 4;

const ZEROTH_TAGS: Record<Exclude<TextField, 'dateTaken'>, number> = {
  make: MAKE,
  model: MODEL,
  artist: ARTIST,
  copyright: COPYRIGHT,
  description: DESCRIPTION,
};

/** Each field's name, as the form labels it. */
export const LABELS: Record<TextField, string> = {
  dateTaken: s.dateTaken,
  make: s.make,
  model: s.model,
  artist: s.artist,
  copyright: s.copyright,
  description: s.description,
};

/* ------------------------------------------------------------------------ */
/* JPEG segments.                                                           */
/* ------------------------------------------------------------------------ */

type Span = { start: number; end: number };
type JpegLayout = {
  /** EXIF segments, in file order: the first is the one readers use. */
  exif: Span[];
  /** Where a new EXIF segment goes: after the start marker and any JFIF (APP0) segments. */
  insertAt: number;
  truncated: boolean;
  /** An XMP segment names a GPS latitude or longitude. */
  xmpLocation: boolean;
};

function isExifSegment(bytes: Uint8Array, start: number, end: number): boolean {
  return (
    end - start >= 10 &&
    bytes[start + 4] === 0x45 &&
    bytes[start + 5] === 0x78 &&
    bytes[start + 6] === 0x69 &&
    bytes[start + 7] === 0x66 &&
    bytes[start + 8] === 0 &&
    bytes[start + 9] === 0
  );
}

const XMP_PREFIXES = ['http://ns.adobe.com/xap/1.0/\0', 'http://ns.adobe.com/xmp/extension/\0'];

/** Whether an APP1 segment is XMP that records a position (exif:GPSLatitude and the like). */
function xmpHasLocation(bytes: Uint8Array, start: number, end: number): boolean {
  const text = String.fromCharCode(...bytes.subarray(start + 4, Math.min(end, start + 4 + 40)));
  if (!XMP_PREFIXES.some((prefix) => text.startsWith(prefix))) return false;
  const body = new TextDecoder('latin1').decode(bytes.subarray(start + 4, end));
  return /gps(latitude|longitude)/i.test(body);
}

/** Walks the segments before the picture data. Throws for anything that is not a sound JPEG. */
function scanJpeg(bytes: Uint8Array): JpegLayout {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new ToolError(s.notJpeg);
  const exif: Span[] = [];
  let insertAt = 2;
  let pos = 2;
  let sawOther = false;
  let xmpLocation = false;
  for (;;) {
    if (pos + 2 > bytes.length) throw new ToolError(s.cutShort);
    if (bytes[pos] !== 0xff) throw new ToolError(s.damagedJpeg);
    const marker = bytes[pos + 1] ?? 0;
    if (marker === 0xff) {
      pos += 1;
      continue;
    }
    if (marker === 0xda) break;
    if (marker === 0xd9) throw new ToolError(s.damagedJpeg);
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      pos += 2;
      continue;
    }
    if (pos + 4 > bytes.length) throw new ToolError(s.cutShort);
    const length = ((bytes[pos + 2] ?? 0) << 8) | (bytes[pos + 3] ?? 0);
    if (length < 2) throw new ToolError(s.damagedJpeg);
    const end = pos + 2 + length;
    if (end > bytes.length) throw new ToolError(s.cutShort);
    if (marker === 0xe1 && isExifSegment(bytes, pos, end)) exif.push({ start: pos, end });
    else if (marker === 0xe1) xmpLocation ||= xmpHasLocation(bytes, pos, end);
    else if (marker === 0xe0 && !sawOther) insertAt = end;
    if (marker !== 0xe0) sawOther = true;
    pos = end;
  }
  return { exif, insertAt, truncated: !hasEndMarker(bytes, pos), xmpLocation };
}

/** In entropy-coded data 0xFF is always followed by 0x00 or a restart marker, so FF D9 ends it. */
function hasEndMarker(bytes: Uint8Array, from: number): boolean {
  let at = bytes.indexOf(0xff, from);
  while (at >= 0 && at + 1 < bytes.length) {
    if (bytes[at + 1] === 0xd9) return true;
    at = bytes.indexOf(0xff, at + 1);
  }
  return false;
}

/* ------------------------------------------------------------------------ */
/* The EXIF block's structure, checked before piexifjs reads it.           */
/* ------------------------------------------------------------------------ */

const TYPE_SIZE: Readonly<Record<number, number>> = {
  1: 1,
  2: 1,
  3: 2,
  4: 4,
  5: 8,
  6: 1,
  7: 1,
  8: 2,
  9: 4,
  10: 8,
  11: 4,
  12: 8,
};

type IfdName = '0th' | 'Exif' | 'GPS' | 'Interop' | '1st';

/** The IFDs a pointer tag leads to, by the names piexifjs gives them. */
const EXIF_IFD = code`Exif` as IfdName;
const INTEROP_IFD = code`Interop` as IfdName;
type RawTag = { ifd: IfdName; tag: number };

/**
 * Lists every tag of the TIFF structure inside an EXIF block, or returns null when an IFD or a
 * value lies outside the block, an IFD is visited twice, or a tag has an unknown type.
 */
function walkTiff(tiff: Uint8Array): RawTag[] | null {
  if (tiff.length < 8) return null;
  const le = tiff[0] === 0x49 && tiff[1] === 0x49;
  if (!le && !(tiff[0] === 0x4d && tiff[1] === 0x4d)) return null;
  const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength);
  if (view.getUint16(2, le) !== 42) return null;
  const tags: RawTag[] = [];
  const seen = new Set<number>();
  const pointers: { ifd: IfdName; offset: number }[] = [
    { ifd: '0th', offset: view.getUint32(4, le) },
  ];
  for (let next = pointers.shift(); next; next = pointers.shift()) {
    const { ifd, offset } = next;
    if (seen.has(offset) || offset < 8 || offset + 2 > tiff.length) return null;
    seen.add(offset);
    const count = view.getUint16(offset, le);
    if (offset + 2 + count * 12 + (ifd === '0th' ? 4 : 0) > tiff.length) return null;
    for (let i = 0; i < count; i += 1) {
      const at = offset + 2 + i * 12;
      const tag = view.getUint16(at, le);
      const type = view.getUint16(at + 2, le);
      const n = view.getUint32(at + 4, le);
      const size = TYPE_SIZE[type];
      if (!size) return null;
      if (n * size > 4 && view.getUint32(at + 8, le) + n * size > tiff.length) return null;
      tags.push({ ifd, tag });
      const target = view.getUint32(at + 8, le);
      if (ifd === '0th' && tag === EXIF_POINTER) pointers.push({ ifd: EXIF_IFD, offset: target });
      if (ifd === '0th' && tag === GPS_POINTER) pointers.push({ ifd: 'GPS', offset: target });
      if (ifd === 'Exif' && tag === INTEROP_POINTER) {
        pointers.push({ ifd: INTEROP_IFD, offset: target });
      }
    }
    if (ifd === '0th') {
      const first = view.getUint32(offset + 2 + count * 12, le);
      if (first !== 0) pointers.push({ ifd: '1st', offset: first });
    }
  }
  return tags;
}

/* ------------------------------------------------------------------------ */
/* piexifjs, binary strings and text.                                       */
/* ------------------------------------------------------------------------ */

type Piexif = typeof piexifModule;
type ExifDict = piexifModule.ExifDict;
type IfdDict = Record<number, unknown>;

let piexifLoaded: Promise<Piexif> | null = null;

/** piexifjs, with the EXIF 2.31 time-zone tags added to its tables so a rewrite keeps them. */
function loadPiexif(): Promise<Piexif> {
  piexifLoaded ??= import('piexifjs').then(({ default: piexif }) => {
    const exif = piexif.TAGS.Exif;
    exif[OFFSET_TIME] ??= { name: 'OffsetTime', type: 'Ascii' };
    exif[OFFSET_TIME_ORIGINAL] ??= { name: 'OffsetTimeOriginal', type: 'Ascii' };
    exif[OFFSET_TIME_DIGITIZED] ??= { name: 'OffsetTimeDigitized', type: 'Ascii' };
    return piexif;
  });
  return piexifLoaded;
}

/** One character per byte, as piexifjs wants. */
function toBinary(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 4096) {
    out += String.fromCharCode(...bytes.subarray(i, i + 4096));
  }
  return out;
}

function fromBinary(text: string): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i += 1) out[i] = text.charCodeAt(i) & 0xff;
  return out;
}

/** An EXIF text value: UTF-8 if it is valid UTF-8 (as phones write it), else Latin-1. */
function readText(value: unknown): string {
  if (typeof value === 'number') return String(value);
  if (typeof value !== 'string') return '';
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(fromBinary(value));
  } catch {
    text = value;
  }
  let end = text.length;
  while (end > 0 && text.charCodeAt(end - 1) === 0) end -= 1;
  return text.slice(0, end).trim();
}

function writeText(text: string): string {
  return toBinary(new TextEncoder().encode(text));
}

/* ------------------------------------------------------------------------ */
/* Dates and coordinates.                                                   */
/* ------------------------------------------------------------------------ */

/** "2024:06:01 14:30:00" as the form shows it: "2024-06-01 14:30:00". */
function showDate(value: string): string {
  const match = /^(\d{4}):(\d{2}):(\d{2})([ T].*)?$/.exec(value);
  return match ? `${match[1]}-${match[2]}-${match[3]}${match[4] ?? ''}` : value;
}

function daysIn(year: number, month: number): number {
  if (month === 2) return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

/**
 * A date and time as typed ("2024-06-01 14:30", "2024:06:01 14:30:05", "2024-06-01T14:30") in
 * the EXIF form "YYYY:MM:DD HH:MM:SS". Parsed by hand: no time zone is implied or applied.
 */
export function parseDateTaken(text: string): string {
  const typed = text.trim();
  const match =
    /^(\d{4})[-:/.](\d{1,2})[-:/.](\d{1,2})(?:[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(typed);
  if (!match) throw new ToolError(s.badDate(typed));
  const [year = 0, month = 0, day = 0, hour = 0, minute = 0, second = 0] = match
    .slice(1)
    .map((part) => (part === undefined ? 0 : Number(part)));
  if (
    year < 1 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > daysIn(year, month) ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    throw new ToolError(s.badDate(typed));
  }
  const two = (n: number) => String(n).padStart(2, '0');
  return `${String(year).padStart(4, '0')}:${two(month)}:${two(day)} ${two(hour)}:${two(minute)}:${two(second)}`;
}

/** A signed decimal number of degrees, with a dot or a comma for the decimal sign. */
function parseDegrees(text: string, limit: number, error: string): number {
  let cleaned = text.trim().replace(/−/g, '-');
  if (!cleaned.includes('.')) cleaned = cleaned.replace(',', '.');
  if (!/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(cleaned)) throw new ToolError(error);
  const value = Number(cleaned);
  if (!Number.isFinite(value) || Math.abs(value) > limit) throw new ToolError(error);
  return value;
}

type Rational = [number, number];

/** Degrees as EXIF stores them: whole degrees, whole minutes, seconds to 1/10,000. */
export function toDms(value: number): [Rational, Rational, Rational] {
  const units = Math.round(Math.abs(value) * 36_000_000);
  const degrees = Math.floor(units / 36_000_000);
  const minutes = Math.floor((units % 36_000_000) / 600_000);
  const seconds = units % 600_000;
  return [
    [degrees, 1],
    [minutes, 1],
    [seconds, 10_000],
  ];
}

function fromDms(value: unknown, ref: unknown, negative: string): number | null {
  if (!Array.isArray(value) || value.length < 1) return null;
  let total = 0;
  for (let i = 0; i < Math.min(3, value.length); i += 1) {
    const part: unknown = value[i];
    if (!Array.isArray(part)) return null;
    const [num, den] = part as unknown[];
    if (typeof num !== 'number' || typeof den !== 'number' || den === 0) return null;
    total += num / den / 60 ** i;
  }
  const sign = typeof ref === 'string' && ref.toUpperCase().startsWith(negative) ? -1 : 1;
  return sign * total;
}

/** A coordinate for the form: up to seven decimals, no trailing zeros. */
function showDegrees(value: number): string {
  return String(Number(value.toFixed(7)));
}

/* ------------------------------------------------------------------------ */
/* Reading.                                                                 */
/* ------------------------------------------------------------------------ */

function emptyFields(): ExifFields {
  return {
    dateTaken: '',
    make: '',
    model: '',
    artist: '',
    copyright: '',
    description: '',
    latitude: '',
    longitude: '',
  };
}

function emptyPresent(): JpegInfo['present'] {
  return {
    dateTaken: false,
    make: false,
    model: false,
    artist: false,
    copyright: false,
    description: false,
    location: false,
  };
}

type Loaded = { dict: ExifDict; unknownTags: number } | null;

async function loadBlock(bytes: Uint8Array, span: Span): Promise<Loaded> {
  const raw = walkTiff(bytes.subarray(span.start + 10, span.end));
  if (!raw) return null;
  const piexif = await loadPiexif();
  let dict: ExifDict;
  try {
    dict = piexif.load(toBinary(bytes.subarray(span.start + 4, span.end)));
  } catch {
    return null;
  }
  const known = raw.filter(({ ifd, tag }) => {
    return tag in piexif.TAGS[ifd];
  }).length;
  return { dict, unknownTags: raw.length - known };
}

/** Reads what a JPEG's EXIF says about the fields this tool edits. */
export async function openJpeg(bytes: Uint8Array): Promise<JpegInfo> {
  const layout = scanJpeg(bytes);
  const first = layout.exif[0];
  const info: JpegInfo = {
    hasExif: Boolean(first),
    damaged: false,
    fields: emptyFields(),
    present: emptyPresent(),
    orientation: null,
    exifBytes: first ? first.end - first.start : 0,
    unknownTags: 0,
    hasThumbnail: false,
    truncated: layout.truncated,
    xmpLocation: layout.xmpLocation,
  };
  if (!first) return info;
  const loaded = await loadBlock(bytes, first);
  if (!loaded) {
    info.damaged = true;
    return info;
  }
  const { dict } = loaded;
  info.unknownTags = loaded.unknownTags;
  const zeroth: IfdDict = dict['0th'] ?? {};
  const exif: IfdDict = dict.Exif ?? {};
  const gps: IfdDict = dict.GPS ?? {};
  for (const [field, tag] of Object.entries(ZEROTH_TAGS) as [TextField, number][]) {
    if (tag in zeroth) {
      info.present[field] = true;
      info.fields[field] = readText(zeroth[tag]);
    }
  }
  if (DATE_ORIGINAL in exif) {
    info.present.dateTaken = true;
    info.fields.dateTaken = showDate(readText(exif[DATE_ORIGINAL]));
  }
  if (LAT in gps || LON in gps) {
    info.present.location = true;
    const latitude = fromDms(gps[LAT], gps[LAT_REF], 'S');
    const longitude = fromDms(gps[LON], gps[LON_REF], 'W');
    if (latitude !== null && longitude !== null) {
      info.fields.latitude = showDegrees(latitude);
      info.fields.longitude = showDegrees(longitude);
    }
  }
  const orientation = zeroth[ORIENTATION];
  info.orientation = typeof orientation === 'number' ? orientation : null;
  info.hasThumbnail = typeof dict.thumbnail === 'string' && dict.thumbnail.length > 0;
  return info;
}

/* ------------------------------------------------------------------------ */
/* Writing.                                                                 */
/* ------------------------------------------------------------------------ */

function checkedText(field: TextField, text: string): string {
  const value = text.trim();
  if (new TextEncoder().encode(value).length > MAX_TEXT_BYTES) {
    throw new ToolError(s.tooLong(LABELS[field], MAX_TEXT_BYTES));
  }
  return value;
}

function applyChanges(dict: ExifDict, changes: Changes): void {
  const zeroth: IfdDict = (dict['0th'] ??= {});
  const exif: IfdDict = (dict.Exif ??= {});
  for (const [field, tag] of Object.entries(ZEROTH_TAGS) as [TextField, number][]) {
    const change = changes[field];
    if (change === undefined) continue;
    const text = change === null ? '' : checkedText(field, change);
    if (text === '') delete zeroth[tag];
    else zeroth[tag] = writeText(text);
  }
  const date = changes.dateTaken;
  if (date !== undefined) {
    // The fraction of a second and the time zone belong to the old time: they go with it.
    delete exif[SUBSEC_ORIGINAL];
    delete exif[OFFSET_TIME_ORIGINAL];
    if (date === null || date.trim() === '') delete exif[DATE_ORIGINAL];
    else exif[DATE_ORIGINAL] = parseDateTaken(date);
  }
  const location = changes.location;
  if (location === undefined) return;
  const blankLat = location === null || location.latitude.trim() === '';
  const blankLon = location === null || location.longitude.trim() === '';
  if (location === null || (blankLat && blankLon)) {
    // The whole GPS block is location: altitude, direction, the satellites' time.
    dict.GPS = {};
    return;
  }
  if (blankLat || blankLon) throw new ToolError(s.locationNeedsBoth);
  const latitude = parseDegrees(location.latitude, 90, s.badLatitude(location.latitude.trim()));
  const longitude = parseDegrees(
    location.longitude,
    180,
    s.badLongitude(location.longitude.trim()),
  );
  const gps: IfdDict = (dict.GPS ??= {});
  gps[GPS_VERSION] ??= [2, 3, 0, 0];
  gps[LAT_REF] = latitude < 0 ? 'S' : 'N';
  gps[LAT] = toDms(latitude);
  gps[LON_REF] = longitude < 0 ? 'W' : 'E';
  gps[LON] = toDms(longitude);
}

function segment(payload: Uint8Array): Uint8Array {
  if (payload.length > MAX_SEGMENT_PAYLOAD) throw new ToolError(s.blockTooLarge);
  const out = new Uint8Array(payload.length + 4);
  out[0] = 0xff;
  out[1] = 0xe1;
  out[2] = (payload.length + 2) >> 8;
  out[3] = (payload.length + 2) & 0xff;
  out.set(payload, 4);
  return out;
}

/** The file with `remove` cut out and `insert` put in at an offset of the original. */
function splice(
  bytes: Uint8Array,
  remove: Span[],
  insert: { at: number; data: Uint8Array } | null,
): Uint8Array<ArrayBuffer> {
  const parts: Uint8Array[] = [];
  let pos = 0;
  let pending = insert;
  for (const cut of [...remove].sort((a, b) => a.start - b.start)) {
    if (pending && pending.at <= cut.start) {
      parts.push(bytes.subarray(pos, pending.at), pending.data);
      pos = pending.at;
      pending = null;
    }
    parts.push(bytes.subarray(pos, cut.start));
    pos = cut.end;
  }
  if (pending) {
    parts.push(bytes.subarray(pos, pending.at), pending.data);
    pos = pending.at;
  }
  parts.push(bytes.subarray(pos));
  const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

function dumpBlock(piexif: Piexif, dict: ExifDict): { payload: Uint8Array; dropped: boolean } {
  try {
    return { payload: fromBinary(piexif.dump(dict)), dropped: false };
  } catch (error) {
    if (!dict.thumbnail) throw error;
  }
  // A thumbnail piexifjs cannot parse: carry everything else over without it.
  const rest: ExifDict = { ...dict, '1st': {} };
  delete rest.thumbnail;
  return { payload: fromBinary(piexif.dump(rest)), dropped: true };
}

/**
 * Writes the changes into the photo's EXIF segment, or removes EXIF altogether. Only that segment
 * changes; the returned file is otherwise the original, byte for byte.
 */
export async function writeExif(bytes: Uint8Array, options: WriteOptions): Promise<WriteResult> {
  const layout = scanJpeg(bytes);
  const first = layout.exif[0];
  const piexif = await loadPiexif();

  if (options.mode === 'remove-all') {
    let keep: Uint8Array | null = null;
    if (options.keepOrientation && first) {
      const loaded = await loadBlock(bytes, first);
      const orientation = loaded?.dict['0th']?.[ORIENTATION];
      if (typeof orientation === 'number' && orientation !== 1) {
        keep = segment(fromBinary(piexif.dump({ '0th': { [ORIENTATION]: orientation } })));
      }
    }
    const at = first ? first.start : layout.insertAt;
    return {
      bytes: splice(bytes, layout.exif, keep ? { at, data: keep } : null),
      exifBytes: keep?.length ?? 0,
      thumbnailDropped: false,
    };
  }

  let dict: ExifDict = {};
  if (first) {
    // A damaged block is replaced by one holding only what is written now.
    const loaded = await loadBlock(bytes, first);
    if (loaded) dict = loaded.dict;
  }
  applyChanges(dict, options.changes);
  let block: { payload: Uint8Array; dropped: boolean };
  try {
    block = dumpBlock(piexif, dict);
  } catch {
    throw new ToolError(s.cannotRewrite);
  }
  const data = segment(block.payload);
  const out = first
    ? splice(bytes, [first], { at: first.start, data })
    : splice(bytes, [], { at: layout.insertAt, data });
  return { bytes: out, exifBytes: data.length, thumbnailDropped: block.dropped };
}

/** How many fields a set of changes writes and how many it removes. */
export function countChanges(changes: Changes): { set: number; removed: number } {
  let set = 0;
  let removed = 0;
  for (const key of [...FIELD_KEYS, 'location'] as const) {
    const change = changes[key];
    if (change === undefined) continue;
    const blank =
      change === null ||
      (typeof change === 'string'
        ? change.trim() === ''
        : change.latitude.trim() === '' && change.longitude.trim() === '');
    if (blank) removed += 1;
    else set += 1;
  }
  return { set, removed };
}

/**
 * The changes the form holds, compared with what the photo said: only fields that differ, with
 * a field marked for removal as null.
 */
export function changesFrom(
  original: ExifFields,
  edited: ExifFields,
  removed: ReadonlySet<TextField | 'location'>,
  present: JpegInfo['present'],
): Changes {
  const changes: Changes = {};
  for (const key of FIELD_KEYS) {
    if (removed.has(key)) {
      if (present[key]) changes[key] = null;
    } else if (edited[key].trim() !== original[key].trim()) {
      changes[key] = edited[key];
    }
  }
  if (removed.has('location')) {
    if (present.location) changes.location = null;
  } else if (
    edited.latitude.trim() !== original.latitude.trim() ||
    edited.longitude.trim() !== original.longitude.trim()
  ) {
    changes.location = { latitude: edited.latitude, longitude: edited.longitude };
  }
  return changes;
}
