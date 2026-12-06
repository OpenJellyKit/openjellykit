/* eslint-disable toolbox/no-hardcoded-strings -- test fixtures: box types, codec ids and field values, never shown to anyone. */
/**
 * Builders for test files: ISO base media boxes and EBML elements put together byte by byte, so
 * every structure the readers meet can be made exactly, broken ones included. Imported only by
 * tests.
 */

export function concat(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

export function be(value: number, bytes: number): Uint8Array {
  const out = new Uint8Array(bytes);
  let v = value;
  for (let i = bytes - 1; i >= 0; i--) {
    out[i] = v % 256;
    v = Math.floor(v / 256);
  }
  return out;
}

export function ascii(text: string): Uint8Array {
  return new Uint8Array([...text].map((c) => c.charCodeAt(0) & 0xff));
}

export function utf8(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

export function bytes(...values: number[]): Uint8Array {
  return new Uint8Array(values);
}

export function zeros(count: number): Uint8Array {
  return new Uint8Array(count);
}

/** A box with a 32-bit size. `type` is four characters; © is written as the byte 0xA9. */
export function box(type: string, ...payload: Uint8Array[]): Uint8Array {
  const body = concat(...payload);
  return concat(be(8 + body.length, 4), ascii(type), body);
}

/** A box with size 1 and a 64-bit size after the type. `declared` overrides the real size. */
export function box64(type: string, payload: Uint8Array, declared?: number): Uint8Array {
  return concat(be(1, 4), ascii(type), be(declared ?? 16 + payload.length, 8), payload);
}

export function fullBox(
  type: string,
  version: number,
  flags: number,
  ...payload: Uint8Array[]
): Uint8Array {
  return box(type, bytes(version), be(flags, 3), ...payload);
}

export function ftyp(major: string, compatible: string[] = ['isom']): Uint8Array {
  return box('ftyp', ascii(major), be(0x200, 4), ...compatible.map(ascii));
}

export function mvhd(o: {
  timescale: number;
  duration: number;
  created?: number;
  modified?: number;
  version?: 0 | 1;
}): Uint8Array {
  const v1 = o.version === 1;
  const n = v1 ? 8 : 4;
  return fullBox(
    'mvhd',
    v1 ? 1 : 0,
    0,
    be(o.created ?? 0, n),
    be(o.modified ?? 0, n),
    be(o.timescale, 4),
    be(o.duration, n),
    zeros(80),
  );
}

/**
 * Identity, or a rotation given in degrees clockwise, as QuickTime and MP4 write it. `mirror`
 * flips the unrotated picture left to right.
 */
export function matrix(rotation: 0 | 90 | 180 | 270 = 0, mirror = false): Uint8Array {
  const one = 0x10000;
  const neg = 0x100000000 - one;
  const [a, b, c, d] = mirror
    ? [neg, 0, 0, one]
    : rotation === 90
      ? [0, one, neg, 0]
      : rotation === 180
        ? [neg, 0, 0, neg]
        : rotation === 270
          ? [0, neg, one, 0]
          : [one, 0, 0, one];
  return concat(
    be(a, 4),
    be(b, 4),
    be(0, 4),
    be(c, 4),
    be(d, 4),
    be(0, 4),
    be(0, 4),
    be(0, 4),
    be(0x40000000, 4),
  );
}

export function tkhd(o: {
  id: number;
  duration?: number;
  width?: number;
  height?: number;
  rotation?: 0 | 90 | 180 | 270;
  mirror?: boolean;
  version?: 0 | 1;
  enabled?: boolean;
}): Uint8Array {
  const v1 = o.version === 1;
  const n = v1 ? 8 : 4;
  return fullBox(
    'tkhd',
    v1 ? 1 : 0,
    o.enabled === false ? 0 : 3,
    be(0, n),
    be(0, n),
    be(o.id, 4),
    be(0, 4),
    be(o.duration ?? 0, n),
    zeros(8),
    zeros(8),
    matrix(o.rotation ?? 0, o.mirror ?? false),
    be((o.width ?? 0) * 65536, 4),
    be((o.height ?? 0) * 65536, 4),
  );
}

/** A packed ISO 639-2 language code. */
export function language(code: string): Uint8Array {
  const [a = 0, b = 0, c = 0] = [...code].map((ch) => ch.charCodeAt(0) - 0x60);
  return be((a << 10) | (b << 5) | c, 2);
}

export function mdhd(o: {
  timescale: number;
  duration: number;
  language?: string;
  version?: 0 | 1;
}): Uint8Array {
  const v1 = o.version === 1;
  const n = v1 ? 8 : 4;
  return fullBox(
    'mdhd',
    v1 ? 1 : 0,
    0,
    be(0, n),
    be(0, n),
    be(o.timescale, 4),
    be(o.duration, n),
    o.language ? language(o.language) : be(0x55c4, 2),
    zeros(2),
  );
}

export function hdlr(handler: string): Uint8Array {
  return fullBox('hdlr', 0, 0, zeros(4), ascii(handler), zeros(12), ascii('Handler'), zeros(1));
}

export function visualEntry(
  type: string,
  width: number,
  height: number,
  ...children: Uint8Array[]
): Uint8Array {
  return box(
    type,
    zeros(6),
    be(1, 2),
    zeros(16),
    be(width, 2),
    be(height, 2),
    be(0x480000, 4),
    be(0x480000, 4),
    zeros(4),
    be(1, 2),
    zeros(32),
    be(0x18, 2),
    be(0xffff, 2),
    ...children,
  );
}

export function audioEntry(
  type: string,
  channels: number,
  sampleRate: number,
  ...children: Uint8Array[]
): Uint8Array {
  return box(
    type,
    zeros(6),
    be(1, 2),
    zeros(8),
    be(channels, 2),
    be(16, 2),
    zeros(4),
    be((sampleRate & 0xffff) * 65536, 4),
    ...children,
  );
}

export function stsd(entry: Uint8Array): Uint8Array {
  return fullBox('stsd', 0, 0, be(1, 4), entry);
}

export function stts(entries: [count: number, delta: number][]): Uint8Array {
  return fullBox(
    'stts',
    0,
    0,
    be(entries.length, 4),
    ...entries.map(([count, delta]) => concat(be(count, 4), be(delta, 4))),
  );
}

export function stsz(sizes: number[] | { fixed: number; count: number }): Uint8Array {
  if (!Array.isArray(sizes)) {
    return fullBox('stsz', 0, 0, be(sizes.fixed, 4), be(sizes.count, 4));
  }
  return fullBox('stsz', 0, 0, be(0, 4), be(sizes.length, 4), ...sizes.map((n) => be(n, 4)));
}

/** An `esds` box for MPEG-4 audio with the given AudioSpecificConfig bytes. */
export function esds(objectTypeIndication: number, specific: Uint8Array): Uint8Array {
  const decoderSpecific = concat(bytes(5, specific.length), specific);
  const decoderConfig = concat(
    bytes(4, 13 + decoderSpecific.length, objectTypeIndication, 0x15),
    be(0, 3),
    be(192000, 4),
    be(128000, 4),
    decoderSpecific,
  );
  const es = concat(bytes(3, 3 + decoderConfig.length + 3), be(1, 2), bytes(0), decoderConfig);
  return fullBox('esds', 0, 0, es, bytes(6, 1, 2));
}

export function trak(o: {
  tkhd: Uint8Array;
  mdhd: Uint8Array;
  handler: string;
  entry?: Uint8Array;
  stts?: Uint8Array;
  stsz?: Uint8Array;
}): Uint8Array {
  const stbl = box(
    'stbl',
    ...(o.entry ? [stsd(o.entry)] : []),
    ...(o.stts ? [o.stts] : []),
    ...(o.stsz ? [o.stsz] : []),
  );
  return box('trak', o.tkhd, box('mdia', o.mdhd, hdlr(o.handler), box('minf', stbl)));
}

/** An `ilst` item with a UTF-8 `data` box. */
export function ilstItem(type: string | number, value: string): Uint8Array {
  const typeBytes = typeof type === 'number' ? be(type, 4) : ascii(type);
  const data = box('data', be(1, 4), zeros(4), utf8(value));
  const body = concat(typeBytes, data);
  return concat(be(4 + body.length, 4), body);
}

/** A QuickTime `meta` (not a full box) with `keys` and an `ilst` indexed by them. */
export function quickTimeMeta(entries: [key: string, value: string][]): Uint8Array {
  const keys = fullBox(
    'keys',
    0,
    0,
    be(entries.length, 4),
    ...entries.map(([key]) => concat(be(8 + utf8(key).length, 4), ascii('mdta'), utf8(key))),
  );
  const ilst = box('ilst', ...entries.map(([, value], i) => ilstItem(i + 1, value)));
  return box('meta', hdlr('mdta'), keys, ilst);
}

/** An iTunes-style `meta` (a full box) holding an `ilst`. */
export function itunesMeta(items: [type: string, value: string][]): Uint8Array {
  return fullBox(
    'meta',
    0,
    0,
    hdlr('mdir'),
    box('ilst', ...items.map(([type, value]) => ilstItem(type, value))),
  );
}

/** A QuickTime international text atom in `udta` (`©xyz`, `©nam`…). */
export function udtaText(type: string, value: string): Uint8Array {
  const text = utf8(value);
  return box(type, be(text.length, 2), be(0x15c7, 2), text);
}

// EBML

/** An EBML element id as written, marker bits included. */
export function ebmlId(id: number): Uint8Array {
  const length = id > 0xffffff ? 4 : id > 0xffff ? 3 : id > 0xff ? 2 : 1;
  return be(id, length);
}

/** The shortest EBML size for `value` (or an 8-byte one when asked). */
export function ebmlSize(value: number, length?: number): Uint8Array {
  let n = length ?? 1;
  while (length === undefined && value >= 2 ** (7 * n) - 1) n++;
  const out = be(value, n);
  out[0] = (out[0] ?? 0) | (0x80 >> (n - 1));
  return out;
}

export function el(id: number, ...payload: Uint8Array[]): Uint8Array {
  const body = concat(...payload);
  return concat(ebmlId(id), ebmlSize(body.length), body);
}

/** An element whose size says "unknown" (all ones), as live recordings write Segment and Cluster. */
export function elUnknown(id: number, ...payload: Uint8Array[]): Uint8Array {
  return concat(ebmlId(id), bytes(0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff), ...payload);
}

export function elUint(id: number, value: number): Uint8Array {
  let n = 1;
  while (value >= 2 ** (8 * n) && n < 8) n++;
  return el(id, be(value, n));
}

export function elFloat(id: number, value: number, length: 4 | 8 = 8): Uint8Array {
  const out = new Uint8Array(length);
  const view = new DataView(out.buffer);
  if (length === 4) view.setFloat32(0, value);
  else view.setFloat64(0, value);
  return el(id, out);
}

export function elString(id: number, value: string): Uint8Array {
  return el(id, utf8(value));
}

export const EBML = {
  header: 0x1a45dfa3,
  docType: 0x4282,
  docTypeVersion: 0x4287,
  segment: 0x18538067,
  seekHead: 0x114d9b74,
  seek: 0x4dbb,
  seekId: 0x53ab,
  seekPosition: 0x53ac,
  info: 0x1549a966,
  timestampScale: 0x2ad7b1,
  duration: 0x4489,
  dateUtc: 0x4461,
  title: 0x7ba9,
  muxingApp: 0x4d80,
  writingApp: 0x5741,
  tracks: 0x1654ae6b,
  trackEntry: 0xae,
  trackNumber: 0xd7,
  trackUid: 0x73c5,
  trackType: 0x83,
  codecId: 0x86,
  codecPrivate: 0x63a2,
  name: 0x536e,
  language: 0x22b59c,
  flagDefault: 0x88,
  defaultDuration: 0x23e383,
  video: 0xe0,
  pixelWidth: 0xb0,
  pixelHeight: 0xba,
  displayWidth: 0x54b0,
  displayHeight: 0x54ba,
  colour: 0x55b0,
  transfer: 0x55ba,
  audio: 0xe1,
  samplingFrequency: 0xb5,
  channels: 0x9f,
  bitDepth: 0x6264,
  contentEncodings: 0x6d80,
  contentEncoding: 0x6240,
  contentEncryption: 0x5035,
  cluster: 0x1f43b675,
  timecode: 0xe7,
  tags: 0x1254c367,
  tag: 0x7373,
  targets: 0x63c0,
  tagTrackUid: 0x63c5,
  simpleTag: 0x67c8,
  tagName: 0x45a3,
  tagString: 0x4487,
  void: 0xec,
} as const;

export function ebmlHeader(docType: string, version = 4): Uint8Array {
  return el(
    EBML.header,
    elUint(0x4286, 1),
    elUint(0x42f7, 1),
    elUint(0x42f2, 4),
    elUint(0x42f3, 8),
    elString(EBML.docType, docType),
    elUint(EBML.docTypeVersion, version),
    elUint(0x4285, 2),
  );
}
