/*
 * Reading ID3 tags at the level of frames, and turning frames from any ID3v2
 * version into ID3v2.3 bytes, so that what the form does not show can be carried
 * into the new tag. Layouts follow the ID3v2.2, 2.3 and 2.4 specifications and
 * the ID3v2 chapter addendum.
 */

export type Id3Version = 2 | 3 | 4;

export type RawFrame = {
  id: string;
  /** Status flags (first flag byte); 0 for ID3v2.2. */
  status: number;
  /** Format flags (second flag byte); 0 for ID3v2.2. */
  format: number;
  /** The frame body as stored, after tag-level unsynchronisation was undone. */
  data: Uint8Array;
};

export type ParsedTag = {
  version: Id3Version;
  /** Header plus body (plus footer in ID3v2.4), in bytes. */
  totalSize: number;
  frames: RawFrame[];
  /** Bytes after the last readable frame that were neither frames nor padding. */
  unreadable: number;
  /** The frame list stopped at the cap. */
  truncated: boolean;
};

export const MAX_FRAMES = 5000;

export function syncsafe(bytes: Uint8Array, at: number): number {
  return (
    (((bytes[at] ?? 0) & 0x7f) << 21) |
    (((bytes[at + 1] ?? 0) & 0x7f) << 14) |
    (((bytes[at + 2] ?? 0) & 0x7f) << 7) |
    ((bytes[at + 3] ?? 0) & 0x7f)
  );
}

function uint32(bytes: Uint8Array, at: number): number {
  return (
    (((bytes[at] ?? 0) << 24) >>> 0) +
    ((bytes[at + 1] ?? 0) << 16) +
    ((bytes[at + 2] ?? 0) << 8) +
    (bytes[at + 3] ?? 0)
  );
}

export function writeSyncsafe(value: number): number[] {
  return [(value >>> 21) & 0x7f, (value >>> 14) & 0x7f, (value >>> 7) & 0x7f, value & 0x7f];
}

function writeUint32(value: number): number[] {
  return [(value >>> 24) & 0xff, (value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff];
}

/** Undoes unsynchronisation: every 0xFF 0x00 becomes 0xFF. */
export function resync(bytes: Uint8Array): Uint8Array {
  let zeros = 0;
  for (let i = 1; i < bytes.length; i++) if (bytes[i] === 0 && bytes[i - 1] === 0xff) zeros++;
  if (zeros === 0) return bytes;
  const out = new Uint8Array(bytes.length - zeros);
  let o = 0;
  for (let i = 0; i < bytes.length; i++) {
    if (i > 0 && bytes[i] === 0 && bytes[i - 1] === 0xff) continue;
    out[o++] = bytes[i] ?? 0;
  }
  return out;
}

export type TagHeader = {
  version: number;
  flags: number;
  /** Bytes after the 10-byte header, as declared. */
  size: number;
  /** Header, body and footer. */
  totalSize: number;
  /** False when a size byte has its top bit set, which ID3 forbids. */
  sizeValid: boolean;
};

/** The ID3v2 header at `at`, or null if the bytes there are not one. */
export function readTagHeader(bytes: Uint8Array, at = 0): TagHeader | null {
  if (at + 10 > bytes.length) return null;
  if (bytes[at] !== 0x49 || bytes[at + 1] !== 0x44 || bytes[at + 2] !== 0x33) return null;
  const version = bytes[at + 3] ?? 0;
  const revision = bytes[at + 4] ?? 0;
  if (version === 0xff || revision === 0xff) return null;
  const flags = bytes[at + 5] ?? 0;
  let sizeValid = true;
  for (let i = 6; i < 10; i++) if ((bytes[at + i] ?? 0) & 0x80) sizeValid = false;
  const size = syncsafe(bytes, at + 6);
  const footer = version === 4 && (flags & 0x10) !== 0 ? 10 : 0;
  return { version, flags, size, totalSize: 10 + size + footer, sizeValid };
}

function validId(bytes: Uint8Array, at: number, length: number): boolean {
  if (at + length > bytes.length) return false;
  for (let i = 0; i < length; i++) {
    const c = bytes[at + i] ?? 0;
    const ok = (c >= 0x41 && c <= 0x5a) || (c >= 0x30 && c <= 0x39);
    if (!ok) return false;
  }
  return true;
}

function idAt(bytes: Uint8Array, at: number, length: number): string {
  let id = '';
  for (let i = 0; i < length; i++) id += String.fromCharCode(bytes[at + i] ?? 0);
  return id;
}

/**
 * The frames in a run of frame bytes. `version` decides the header layout.
 * Used for a whole tag body and for the frames embedded in CHAP and CTOC.
 */
export function readFrames(
  body: Uint8Array,
  version: Id3Version,
): { frames: RawFrame[]; unreadable: number; truncated: boolean } {
  const idLength = version === 2 ? 3 : 4;
  const headerLength = version === 2 ? 6 : 10;
  const frames: RawFrame[] = [];
  let at = 0;
  while (at + headerLength <= body.length) {
    if (body[at] === 0) return { frames, unreadable: 0, truncated: false };
    if (!validId(body, at, idLength))
      return { frames, unreadable: body.length - at, truncated: false };
    if (frames.length >= MAX_FRAMES) return { frames, unreadable: 0, truncated: true };
    const id = idAt(body, at, idLength);
    let size: number;
    if (version === 2) {
      size = ((body[at + 3] ?? 0) << 16) | ((body[at + 4] ?? 0) << 8) | (body[at + 5] ?? 0);
    } else if (version === 3) {
      size = uint32(body, at + 4);
    } else {
      // ID3v2.4 sizes are syncsafe, but some writers stored plain integers.
      // Prefer whichever reading lands on the next frame or the end.
      const safe = syncsafe(body, at + 4);
      const plain = uint32(body, at + 4);
      size = safe;
      if (safe !== plain) {
        const lands = (n: number) => {
          const next = at + headerLength + n;
          return next === body.length || body[next] === 0 || validId(body, next, idLength);
        };
        const highBit = [4, 5, 6, 7].some((i) => ((body[at + i] ?? 0) & 0x80) !== 0);
        if (highBit || (!lands(safe) && lands(plain))) size = plain;
      }
    }
    const start = at + headerLength;
    if (start + size > body.length)
      return { frames, unreadable: body.length - at, truncated: false };
    frames.push({
      id,
      status: version === 2 ? 0 : (body[at + 8] ?? 0),
      format: version === 2 ? 0 : (body[at + 9] ?? 0),
      data: body.subarray(start, start + size),
    });
    at = start + size;
  }
  return { frames, unreadable: 0, truncated: false };
}

/** Parses the tag whose header is given, from the tag's own bytes (header included). */
export function parseTag(tagBytes: Uint8Array, header: TagHeader): ParsedTag {
  const version = header.version as Id3Version;
  let body = tagBytes.subarray(10, 10 + header.size);
  if (version !== 4 && header.flags & 0x80) body = resync(body);
  if (version === 2 && header.flags & 0x40) {
    // ID3v2.2 compression was never defined; nothing in such a tag can be read.
    return {
      version,
      totalSize: header.totalSize,
      frames: [],
      unreadable: body.length,
      truncated: false,
    };
  }
  if (version === 3 && header.flags & 0x40) body = body.subarray(4 + uint32(body, 0));
  if (version === 4 && header.flags & 0x40) body = body.subarray(syncsafe(body, 0));
  const { frames, unreadable, truncated } = readFrames(body, version);
  // In ID3v2.4 the tag-wide flag means every frame is unsynchronised, whether or
  // not the writer also set each frame's own flag.
  if (version === 4 && header.flags & 0x80) for (const frame of frames) frame.format |= 0x02;
  return { version, totalSize: header.totalSize, frames, unreadable, truncated };
}

/* ---------------------------------------------------------------- text */

const decoders = new Map<string, TextDecoder>();
function decoder(label: string): TextDecoder {
  let found = decoders.get(label);
  if (!found) {
    found = new TextDecoder(label);
    decoders.set(label, found);
  }
  return found;
}

/**
 * Decodes one string in an ID3 text encoding: 0 Latin-1 (read as Windows-1252,
 * as players do), 1 UTF-16 with a byte-order mark, 2 UTF-16BE, 3 UTF-8.
 */
export function decodeText(bytes: Uint8Array, encoding: number): string {
  if (encoding === 1) {
    if (bytes[0] === 0xfe && bytes[1] === 0xff)
      return decoder('utf-16be').decode(bytes.subarray(2));
    if (bytes[0] === 0xff && bytes[1] === 0xfe)
      return decoder('utf-16le').decode(bytes.subarray(2));
    return decoder('utf-16le').decode(bytes);
  }
  if (encoding === 2) return decoder('utf-16be').decode(bytes);
  if (encoding === 3) return decoder('utf-8').decode(bytes);
  return decoder('windows-1252').decode(bytes);
}

/** Where the string that starts at `at` ends (its terminator), or the end of the bytes. */
function terminator(bytes: Uint8Array, at: number, encoding: number): number {
  if (encoding === 1 || encoding === 2) {
    for (let i = at; i + 1 < bytes.length; i += 2)
      if (bytes[i] === 0 && bytes[i + 1] === 0) return i;
    return bytes.length;
  }
  const found = bytes.indexOf(0, at);
  return found === -1 ? bytes.length : found;
}

/** Reads a terminated string at `at`; `next` is just past its terminator. */
export function readString(
  bytes: Uint8Array,
  at: number,
  encoding: number,
): { text: string; next: number } {
  const end = terminator(bytes, at, encoding);
  const width = encoding === 1 || encoding === 2 ? 2 : 1;
  return {
    text: decodeText(bytes.subarray(at, end), encoding),
    next: Math.min(bytes.length, end + width),
  };
}

/** Every string in a run of terminated strings (the last may be unterminated). */
export function readStrings(bytes: Uint8Array, encoding: number): string[] {
  const out: string[] = [];
  let at = 0;
  while (at < bytes.length) {
    const { text, next } = readString(bytes, at, encoding);
    out.push(text);
    if (next <= at) break;
    at = next;
  }
  // A trailing terminator is not an extra empty value.
  while (out.length > 1 && out[out.length - 1] === '') out.pop();
  return out;
}

/** UTF-16LE with a byte-order mark: ID3v2.3's encoding 1. */
export function encodeUtf16(text: string): number[] {
  const out = [0xff, 0xfe];
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    out.push(code & 0xff, code >> 8);
  }
  return out;
}

/** The value of a text frame (T…), with several values joined by a slash. */
export function textFrameValue(data: Uint8Array): string {
  if (data.length === 0) return '';
  const values = readStrings(data.subarray(1), data[0] ?? 0);
  return values.join('/');
}

export type CommentValue = { language: string; description: string; text: string };

/** COMM and USLT: encoding, language, description, text. */
export function commentValue(data: Uint8Array): CommentValue | null {
  if (data.length < 4) return null;
  const encoding = data[0] ?? 0;
  const language = String.fromCharCode(data[1] ?? 0, data[2] ?? 0, data[3] ?? 0);
  const description = readString(data, 4, encoding);
  const text = decodeText(data.subarray(description.next), encoding).replace(/\0+$/, '');
  return { language, description: description.text, text };
}

export type PictureValue = { mime: string; type: number; description: string; data: Uint8Array };

/** APIC (ID3v2.3 and 2.4) or PIC (ID3v2.2). */
export function pictureValue(frame: RawFrame, version: Id3Version): PictureValue | null {
  const data = frame.data;
  if (data.length < 4) return null;
  const encoding = data[0] ?? 0;
  let at = 1;
  let mime: string;
  if (version === 2) {
    const format = idAt(data, 1, 3).toUpperCase();
    mime = format === 'JPG' ? 'image/jpeg' : format === 'PNG' ? 'image/png' : format;
    at = 4;
  } else {
    const read = readString(data, 1, 0);
    mime = read.text;
    at = read.next;
  }
  const type = data[at] ?? 0;
  const description = readString(data, at + 1, encoding);
  return { mime, type, description: description.text, data: data.subarray(description.next) };
}

/* ------------------------------------------------- frame body for reading */

/**
 * The body of a frame with the extra bytes its flags add taken off, ready to
 * decode; null when it is compressed or encrypted.
 */
export function frameContent(frame: RawFrame, version: Id3Version): Uint8Array | null {
  let data = frame.data;
  if (version === 3) {
    if (frame.format & 0xc0) return null;
    if (frame.format & 0x20) data = data.subarray(1);
    return data;
  }
  if (version === 4) {
    if (frame.format & 0x0c) return null;
    if (frame.format & 0x02) data = resync(data);
    if (frame.format & 0x40) data = data.subarray(1);
    if (frame.format & 0x01) data = data.subarray(4);
    return data;
  }
  return data;
}

/* ---------------------------------------------------- carrying frames over */

export type DropReason = 'compressed' | 'discard' | 'old-version' | 'encoding' | 'positional';

/** A frame left out of a chapter (CHAP) or table of contents (CTOC) that is itself kept. */
export type LostInside = {
  id: string;
  within: 'CHAP' | 'CTOC';
  element: string;
  reason: DropReason;
};

export type Converted = { bytes: Uint8Array; inside?: LostInside[] } | { dropped: DropReason };

/** Frames that hold no text-encoding byte, so their bodies are the same in 2.3 and 2.4. */
const NO_ENCODING = new Set([
  'UFID',
  'PRIV',
  'POPM',
  'PCNT',
  'MCDI',
  'ETCO',
  'MLLT',
  'SYTC',
  'RVRB',
  'RVA2',
  'EQU2',
  'RBUF',
  'POSS',
  'LINK',
  'AENC',
  'ENCR',
  'GRID',
]);

/** Frames tied to byte positions or to the exact bytes of the old tag. */
const POSITIONAL = new Set(['SEEK', 'ASPI', 'SIGN']);

function frameBytes(id: string, body: Uint8Array | number[], format = 0): Uint8Array {
  const length = body.length;
  const out = new Uint8Array(10 + length);
  for (let i = 0; i < 4; i++) out[i] = id.charCodeAt(i);
  out.set(writeUint32(length), 4);
  out[8] = 0;
  out[9] = format;
  out.set(body, 10);
  return out;
}

function concat(parts: (Uint8Array | number[])[]): Uint8Array {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** A run of strings in encoding 2 or 3 rewritten as encoding 1, terminators included. */
function reencodeStrings(bytes: Uint8Array, from: number, count: number): Uint8Array {
  const parts: (Uint8Array | number[])[] = [];
  let at = 0;
  for (let i = 0; i < count && at <= bytes.length; i++) {
    const { text, next } = readString(bytes, at, from);
    parts.push(encodeUtf16(text), [0, 0]);
    at = next;
  }
  return concat(parts);
}

/**
 * Turns an ID3v2.4 frame body into its ID3v2.3 form. Encodings 0 and 1 mean
 * the same in both; 2 (UTF-16BE) and 3 (UTF-8) exist only in 2.4 and are
 * rewritten as 1 where the frame's layout is known.
 */
function convertBody24(id: string, data: Uint8Array): Converted {
  if (NO_ENCODING.has(id) || (id.startsWith('W') && id !== 'WXXX')) return { bytes: data };
  if (id === 'CHAP' || id === 'CTOC') return convertChapter(id, data);
  const encoding = data[0] ?? 0;
  if (encoding === 0 || encoding === 1) return { bytes: data };
  if (encoding !== 2 && encoding !== 3) return { dropped: 'encoding' };
  if (id.startsWith('T')) {
    // Several values are separated by terminators in 2.4 and by a slash in 2.3.
    const values = readStrings(data.subarray(1), encoding);
    const joined =
      id === 'TXXX' ? [values[0] ?? '', values.slice(1).join('/')] : [values.join('/')];
    const parts: (Uint8Array | number[])[] = [[1]];
    joined.forEach((text, index) => {
      if (index > 0) parts.push([0, 0]);
      parts.push(encodeUtf16(text));
    });
    return { bytes: concat(parts) };
  }
  if (id === 'COMM' || id === 'USLT' || id === 'USER') {
    const header = [1, data[1] ?? 0, data[2] ?? 0, data[3] ?? 0];
    if (id === 'USER') {
      return {
        bytes: concat([header, encodeUtf16(decodeText(data.subarray(4), encoding))]),
      };
    }
    const description = readString(data, 4, encoding);
    const text = decodeText(data.subarray(description.next), encoding).replace(/\0+$/, '');
    return {
      bytes: concat([header, encodeUtf16(description.text), [0, 0], encodeUtf16(text)]),
    };
  }
  if (id === 'WXXX') {
    const description = readString(data, 1, encoding);
    return {
      bytes: concat([[1], encodeUtf16(description.text), [0, 0], data.subarray(description.next)]),
    };
  }
  if (id === 'APIC') {
    const mime = readString(data, 1, 0);
    const type = data[mime.next] ?? 0;
    const description = readString(data, mime.next + 1, encoding);
    return {
      bytes: concat([
        [1],
        data.subarray(1, mime.next),
        [type],
        encodeUtf16(description.text),
        [0, 0],
        data.subarray(description.next),
      ]),
    };
  }
  if (id === 'GEOB') {
    const mime = readString(data, 1, 0);
    const strings = reencodeStrings(data.subarray(mime.next), encoding, 2);
    let at = mime.next;
    for (let i = 0; i < 2; i++) at = readString(data, at, encoding).next;
    return { bytes: concat([[1], data.subarray(1, mime.next), strings, data.subarray(at)]) };
  }
  return { dropped: 'encoding' };
}

/** CHAP and CTOC hold frames of their own, whose headers change between versions. */
function convertChapter(id: string, data: Uint8Array): Converted {
  const element = data.indexOf(0);
  if (element === -1) return { bytes: data };
  let at = element + 1;
  if (id === 'CHAP') at += 16;
  else {
    const count = data[at + 1] ?? 0;
    at += 2;
    for (let i = 0; i < count && at < data.length; i++) {
      const end = data.indexOf(0, at);
      at = end === -1 ? data.length : end + 1;
    }
  }
  if (at > data.length) return { bytes: data };
  const { frames } = readFrames(data.subarray(at), 4);
  const parts: Uint8Array[] = [data.subarray(0, at)];
  const inside: LostInside[] = [];
  const within = id === 'CHAP' ? 'CHAP' : 'CTOC';
  const elementId = idAt(data, 0, element);
  for (const frame of frames) {
    const converted = convertFrame(frame, 4);
    if ('bytes' in converted) {
      parts.push(converted.bytes);
      if (converted.inside) {
        for (const item of converted.inside) inside.push(item);
      }
    } else {
      inside.push({ id: frame.id, within, element: elementId, reason: converted.dropped });
    }
  }
  return { bytes: concat(parts), inside };
}

/**
 * One frame of a tag of the given version, as ID3v2.3 frame bytes (header
 * included), or the reason it cannot be carried over.
 */
export function convertFrame(frame: RawFrame, version: Id3Version): Converted {
  if (version === 2) return { dropped: 'old-version' };
  if (POSITIONAL.has(frame.id)) return { dropped: 'positional' };
  if (version === 3) {
    if (frame.status & 0x80) return { dropped: 'discard' };
    const out = frameBytes(frame.id, frame.data, frame.format);
    out[8] = frame.status;
    return { bytes: out };
  }
  if (frame.status & 0x40) return { dropped: 'discard' };
  if (frame.format & 0x0c) return { dropped: 'compressed' };
  let data = frame.data;
  if (frame.format & 0x02) data = resync(data);
  let group: number | null = null;
  if (frame.format & 0x40) {
    group = data[0] ?? 0;
    data = data.subarray(1);
  }
  if (frame.format & 0x01) data = data.subarray(4);
  const body = convertBody24(frame.id, data);
  if ('dropped' in body) return body;
  // Read-only (0x10 in 2.4) is 0x20 in 2.3; file-alter (0x20) is 0x40.
  const status = ((frame.status & 0x20) << 1) | ((frame.status & 0x10) << 1);
  const out =
    group === null
      ? frameBytes(frame.id, body.bytes)
      : frameBytes(frame.id, concat([[group], body.bytes]), 0x20);
  out[8] = status;
  return { bytes: out, inside: body.inside };
}

/**
 * A text frame in ID3v2.3 form, header included: encoding 0 (Latin-1, for
 * values that are digits) or 1 (UTF-16 with a byte-order mark), several values
 * separated by terminators as IPLS keeps its pairs.
 */
export function textFrame23(id: string, values: string[], encoding: 0 | 1): Uint8Array {
  const parts: (Uint8Array | number[])[] = [[encoding]];
  values.forEach((value, index) => {
    if (index > 0) parts.push(encoding === 1 ? [0, 0] : [0]);
    if (encoding === 1) {
      parts.push(encodeUtf16(value));
    } else {
      const bytes = new Uint8Array(value.length);
      for (let i = 0; i < value.length; i++) bytes[i] = value.charCodeAt(i) & 0xff;
      parts.push(bytes);
    }
  });
  return frameBytes(id, concat(parts));
}

/** The value a chapter's byte offset has when it is not used. */
export const NO_OFFSET = 0xffffffff;

/**
 * Where the start and end byte offsets of a CHAP frame in ID3v2.3 form (header
 * included) are, and its element id; null for another frame, or a chapter whose
 * body is compressed, encrypted or too short to hold them.
 */
export function chapterOffsets(frame: Uint8Array): { at: number; element: string } | null {
  if (frame.length < 10 || idAt(frame, 0, 4) !== 'CHAP') return null;
  const format = frame[9] ?? 0;
  if (format & 0xc0) return null;
  const body = format & 0x20 ? 11 : 10;
  const end = frame.indexOf(0, body);
  if (end === -1 || end + 17 > frame.length) return null;
  return { at: end + 9, element: idAt(frame, body, end - body) };
}

/* ------------------------------------------- other tags at the end of a file */

export type EndTag = 'ape' | 'lyrics3';

/**
 * An APEv2 (or APEv1) tag or a Lyrics3 block that ends where `bytes` end, given
 * the last 32 bytes before any ID3v1 tag.
 */
export function readEndTag(bytes: Uint8Array): EndTag | null {
  if (bytes.length >= 32 && idAt(bytes, bytes.length - 32, 8) === 'APETAGEX') return 'ape';
  const last = idAt(bytes, Math.max(0, bytes.length - 9), Math.min(9, bytes.length));
  if (last === 'LYRICS200' || last === 'LYRICSEND') return 'lyrics3';
  return null;
}

/* ----------------------------------------------------------------- ID3v1 */

export type Id3v1 = {
  title: string;
  artist: string;
  album: string;
  year: string;
  comment: string;
  track: string;
  genre: number;
};

function v1Text(bytes: Uint8Array): string {
  const end = bytes.indexOf(0);
  return decodeText(end === -1 ? bytes : bytes.subarray(0, end), 0).trim();
}

/** The 128-byte ID3v1 (or 1.1) tag, given the last 128 bytes of a file. */
export function readId3v1(tail: Uint8Array): Id3v1 | null {
  if (tail.length !== 128 || tail[0] !== 0x54 || tail[1] !== 0x41 || tail[2] !== 0x47) return null;
  const hasTrack = tail[125] === 0 && tail[126] !== 0;
  return {
    title: v1Text(tail.subarray(3, 33)),
    artist: v1Text(tail.subarray(33, 63)),
    album: v1Text(tail.subarray(63, 93)),
    year: v1Text(tail.subarray(93, 97)),
    comment: v1Text(tail.subarray(97, hasTrack ? 125 : 127)),
    track: hasTrack ? String(tail[126]) : '',
    genre: tail[127] ?? 255,
  };
}
