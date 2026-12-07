import type { FallbackStrategy, SourceEncodingId, TargetEncodingId } from './options';
import { s } from './strings';

export type DetectedEncodingId = Exclude<SourceEncodingId, 'auto'>;

export type BomKind = 'utf-8' | 'utf-16le' | 'utf-16be' | 'utf-32le' | 'utf-32be' | 'none';

export interface BomInfo {
  kind: BomKind;
  length: number;
  hex: string;
}

export interface EncodingCandidate {
  encoding: DetectedEncodingId;
  confidence: number; // 0..100
  isPureAscii?: boolean;
  reason: 'bom' | 'utf16-nulls' | 'utf8-valid' | 'heuristic';
}

export interface DetectionResult {
  encoding: DetectedEncodingId;
  confidence: number;
  isPureAscii: boolean;
  bom: BomInfo;
  candidates: EncodingCandidate[];
}

export interface DecodeResult {
  text: string;
  usedEncoding: DetectedEncodingId;
  hadInvalidBytes: boolean;
}

export interface EncodeResult {
  bytes: Uint8Array;
  unmappableCount: number;
  bomLength: number;
}

export type EolStyle = 'lf' | 'crlf' | 'cr' | 'mixed' | 'none';

export interface TextStats {
  lines: number;
  chars: number;
  eol: EolStyle;
}

export type MojibakePatternId =
  | 'utf8-as-cp1252'
  | 'utf8-as-latin1'
  | 'double-utf8-cp1252'
  | 'double-utf8-latin1'
  | 'utf8-as-cp1251'
  | 'utf8-as-cp1250'
  | 'cp1251-as-cp1252'
  | 'cp1251-as-latin1';

export interface MojibakeCandidate {
  id: MojibakePatternId;
  label: string;
  repaired: string;
  score: number;
  sequencesFixed: number;
}

export interface SampleSpec {
  id: 'win1252' | 'utf16' | 'shiftjis';
  filename: string;
  bytes: Uint8Array;
}

type SingleByteEncoding =
  'windows-1252' | 'iso-8859-1' | 'iso-8859-15' | 'windows-1250' | 'windows-1251' | 'koi8-r';

const reverseTableCache = new Map<SingleByteEncoding, Map<number, number>>();

/**
 * Builds an exact WHATWG reverse map (Unicode code point -> single byte 0..255)
 * by probing TextDecoder once per encoding.
 */
function getSingleByteReverseMap(encoding: SingleByteEncoding): Map<number, number> {
  const cached = reverseTableCache.get(encoding);
  if (cached) return cached;

  const map = new Map<number, number>();
  // Direct 0x00..0x7F ASCII mapping
  for (let b = 0; b < 0x80; b++) {
    map.set(b, b);
  }

  if (encoding === 'iso-8859-1') {
    // True ISO-8859-1 is identity 0x00..0xFF (note: WHATWG TextDecoder maps "iso-8859-1" to windows-1252!)
    for (let b = 0x80; b <= 0xff; b++) {
      map.set(b, b);
    }
  } else {
    const decoder = new TextDecoder(encoding, { fatal: false });
    const buf = new Uint8Array(1);
    for (let b = 0x80; b <= 0xff; b++) {
      buf[0] = b;
      const ch = decoder.decode(buf);
      if (ch.length === 1) {
        const cp = ch.charCodeAt(0);
        if (cp !== 0xfffd && !map.has(cp)) {
          map.set(cp, b);
        }
      }
    }
  }

  reverseTableCache.set(encoding, map);
  return map;
}

/** Detect Unicode BOM prefix on raw bytes. */
export function detectBom(bytes: Uint8Array): BomInfo {
  if (bytes.length >= 4) {
    if (bytes[0] === 0xff && bytes[1] === 0xfe && bytes[2] === 0x00 && bytes[3] === 0x00) {
      return { kind: 'utf-32le', length: 4, hex: 'FF FE 00 00' };
    }
    if (bytes[0] === 0x00 && bytes[1] === 0x00 && bytes[2] === 0xfe && bytes[3] === 0xff) {
      return { kind: 'utf-32be', length: 4, hex: '00 00 FE FF' };
    }
  }
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return { kind: 'utf-8', length: 3, hex: 'EF BB BF' };
  }
  if (bytes.length >= 2) {
    if (bytes[0] === 0xff && bytes[1] === 0xfe) {
      return { kind: 'utf-16le', length: 2, hex: 'FF FE' };
    }
    if (bytes[0] === 0xfe && bytes[1] === 0xff) {
      return { kind: 'utf-16be', length: 2, hex: 'FE FF' };
    }
  }
  return { kind: 'none', length: 0, hex: '' };
}

function decodeUtf32(bytes: Uint8Array, littleEndian: boolean, skipBom: boolean): DecodeResult {
  const offset = skipBom ? 4 : 0;
  let hadInvalid = (bytes.length - offset) % 4 !== 0;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const CHUNK = 4096;
  const codePoints = new Array<number>(CHUNK);
  const chunks: string[] = [];
  let count = 0;
  for (let i = offset; i + 3 < bytes.length; i += 4) {
    const cp = view.getUint32(i, littleEndian);
    if (cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) {
      codePoints[count++] = 0xfffd;
      hadInvalid = true;
    } else {
      codePoints[count++] = cp;
    }
    if (count === CHUNK) {
      chunks.push(String.fromCodePoint(...codePoints));
      count = 0;
    }
  }
  if (count > 0) {
    codePoints.length = count;
    chunks.push(String.fromCodePoint(...codePoints));
  }
  return {
    text: chunks.join(''),
    usedEncoding: littleEndian ? 'utf-32le' : 'utf-32be',
    hadInvalidBytes: hadInvalid,
  };
}

function decodeTrueIso88591(bytes: Uint8Array): string {
  const chunks: string[] = [];
  const step = 4096;
  for (let i = 0; i < bytes.length; i += step) {
    const end = Math.min(i + step, bytes.length);
    chunks.push(String.fromCharCode(...bytes.subarray(i, end)));
  }
  return chunks.join('');
}

/** Decode bytes using a specific encoding. Strips matching BOM automatically. */
export function decodeBytes(bytes: Uint8Array, encoding: DetectedEncodingId): DecodeResult {
  const bom = detectBom(bytes);

  if (encoding === 'utf-32le') {
    return decodeUtf32(bytes, true, bom.kind === 'utf-32le');
  }
  if (encoding === 'utf-32be') {
    return decodeUtf32(bytes, false, bom.kind === 'utf-32be');
  }
  if (encoding === 'iso-8859-1') {
    return { text: decodeTrueIso88591(bytes), usedEncoding: 'iso-8859-1', hadInvalidBytes: false };
  }

  let slice = bytes;
  if (
    (encoding === 'utf-8' && bom.kind === 'utf-8') ||
    (encoding === 'utf-16le' && bom.kind === 'utf-16le') ||
    (encoding === 'utf-16be' && bom.kind === 'utf-16be')
  ) {
    slice = bytes.subarray(bom.length);
  }

  try {
    const strict = new TextDecoder(encoding, { fatal: true, ignoreBOM: true });
    return {
      text: strict.decode(slice),
      usedEncoding: encoding,
      hadInvalidBytes: false,
    };
  } catch {
    const lenient = new TextDecoder(encoding, { fatal: false, ignoreBOM: true });
    return {
      text: lenient.decode(slice),
      usedEncoding: encoding,
      hadInvalidBytes: true,
    };
  }
}

/** Score decoded string plausibility for heuristic charset detection. */
function scoreDecodedSample(text: string, encoding: DetectedEncodingId): number {
  if (text.length === 0) return 0;
  let score = 50;
  let replacement = 0;
  let c1Control = 0;
  let otherControl = 0;
  let latinExt = 0;
  let cyrillic = 0;
  let cjk = 0;
  let punctuation = 0;

  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c === 0xfffd) {
      replacement++;
    } else if (c >= 0x80 && c <= 0x9f) {
      c1Control++;
    } else if (c < 0x20 && c !== 0x09 && c !== 0x0a && c !== 0x0d) {
      otherControl++;
    } else if (c >= 0xc0 && c <= 0x024f) {
      latinExt++;
    } else if (c >= 0x0400 && c <= 0x04ff) {
      cyrillic++;
    } else if (
      (c >= 0x3040 && c <= 0x30ff) ||
      (c >= 0x4e00 && c <= 0x9fff) ||
      (c >= 0xac00 && c <= 0xd7af)
    ) {
      cjk++;
    } else if (c === 0x20ac || (c >= 0x2013 && c <= 0x2026)) {
      punctuation++;
    }
  }

  const len = text.length;
  score -= (replacement / len) * 140;
  score -= (c1Control / len) * 90;
  score -= (otherControl / len) * 100;

  if (encoding === 'windows-1252') {
    score += Math.min(28, (latinExt + punctuation) * 4);
    if (punctuation > 0) score += 12;
  } else if (encoding === 'iso-8859-1') {
    score += Math.min(20, latinExt * 3);
    if (c1Control > 0) score -= 25;
  } else if (encoding === 'windows-1251') {
    score += Math.min(34, (cyrillic / len) * 70);
  } else if (
    encoding === 'shift_jis' ||
    encoding === 'euc-jp' ||
    encoding === 'gbk' ||
    encoding === 'euc-kr'
  ) {
    score += Math.min(42, (cjk / len) * 90);
    if (cjk === 0) score -= 22;
  }

  return Math.max(5, Math.min(96, Math.round(score)));
}

/** Detect character encoding from raw bytes with ranked candidates. */
export function detectEncoding(bytes: Uint8Array): DetectionResult {
  const bom = detectBom(bytes);

  if (bom.kind !== 'none') {
    const enc = bom.kind as DetectedEncodingId;
    return {
      encoding: enc,
      confidence: 100,
      isPureAscii: false,
      bom,
      candidates: [{ encoding: enc, confidence: 100, reason: 'bom' }],
    };
  }

  if (bytes.length === 0) {
    return {
      encoding: 'utf-8',
      confidence: 100,
      isPureAscii: true,
      bom,
      candidates: [{ encoding: 'utf-8', confidence: 100, isPureAscii: true, reason: 'utf8-valid' }],
    };
  }

  const sample = bytes.length > 65536 ? bytes.subarray(0, 65536) : bytes;

  // Check for UTF-16LE / UTF-16BE without BOM via null-byte cadence
  let evenNulls = 0;
  let oddNulls = 0;
  let highBytes = 0;
  for (let i = 0; i < sample.length; i++) {
    const b = sample[i] ?? 0;
    if (b === 0) {
      if (i % 2 === 0) evenNulls++;
      else oddNulls++;
    } else if (b >= 0x80) {
      highBytes++;
    }
  }

  const pairs = Math.floor(sample.length / 2);
  if (pairs >= 4 && sample.length % 2 === 0) {
    if (oddNulls / pairs > 0.3 && evenNulls / pairs < 0.05) {
      return {
        encoding: 'utf-16le',
        confidence: 95,
        isPureAscii: false,
        bom,
        candidates: [
          { encoding: 'utf-16le', confidence: 95, reason: 'utf16-nulls' },
          { encoding: 'utf-8', confidence: 15, reason: 'heuristic' },
        ],
      };
    }
    if (evenNulls / pairs > 0.3 && oddNulls / pairs < 0.05) {
      return {
        encoding: 'utf-16be',
        confidence: 95,
        isPureAscii: false,
        bom,
        candidates: [
          { encoding: 'utf-16be', confidence: 95, reason: 'utf16-nulls' },
          { encoding: 'utf-8', confidence: 15, reason: 'heuristic' },
        ],
      };
    }
  }

  // Pure 7-bit ASCII
  if (highBytes === 0) {
    return {
      encoding: 'utf-8',
      confidence: 100,
      isPureAscii: true,
      bom,
      candidates: [
        { encoding: 'utf-8', confidence: 100, isPureAscii: true, reason: 'utf8-valid' },
        { encoding: 'windows-1252', confidence: 90, isPureAscii: true, reason: 'heuristic' },
      ],
    };
  }

  // Strict UTF-8 validation — if the 64 KB sample ended mid-character, include up to 3 trailing
  // UTF-8 continuation bytes (10xxxxxx) so valid >64 KB UTF-8 files are never split mid-sequence.
  let utf8End = sample.length;
  if (bytes.length > sample.length) {
    const maxEnd = Math.min(bytes.length, sample.length + 3);
    while (utf8End < maxEnd && ((bytes[utf8End] ?? 0) & 0xc0) === 0x80) {
      utf8End++;
    }
  }
  const utf8Sample = utf8End === sample.length ? sample : bytes.subarray(0, utf8End);
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(utf8Sample);
    return {
      encoding: 'utf-8',
      confidence: 99,
      isPureAscii: false,
      bom,
      candidates: [
        { encoding: 'utf-8', confidence: 99, reason: 'utf8-valid' },
        { encoding: 'windows-1252', confidence: 35, reason: 'heuristic' },
      ],
    };
  } catch {
    // Not valid UTF-8: score legacy encodings
  }

  // Check if bytes contain C1 range (0x80..0x9F) — strong Windows-1252 signal vs ISO-8859-1
  let hasC1 = false;
  for (let i = 0; i < sample.length; i++) {
    const b = sample[i] ?? 0;
    if (b >= 0x80 && b <= 0x9f) {
      hasC1 = true;
      break;
    }
  }

  const probeList: DetectedEncodingId[] = [
    'windows-1252',
    'iso-8859-1',
    'shift_jis',
    'gbk',
    'windows-1251',
    'euc-kr',
  ];

  const scored: EncodingCandidate[] = [];
  for (const enc of probeList) {
    const decoded = decodeBytes(sample, enc);
    let conf = scoreDecodedSample(decoded.text, enc);
    if (decoded.hadInvalidBytes) {
      conf = Math.max(5, conf - 35);
    }
    if (enc === 'windows-1252' && hasC1 && !decoded.hadInvalidBytes) {
      conf = Math.min(94, conf + 8);
    }
    scored.push({ encoding: enc, confidence: conf, reason: 'heuristic' });
  }

  scored.sort((a, b) => b.confidence - a.confidence);
  const top = scored[0] ?? {
    encoding: 'windows-1252' as DetectedEncodingId,
    confidence: 60,
    reason: 'heuristic' as const,
  };

  return {
    encoding: top.encoding,
    confidence: top.confidence,
    isPureAscii: false,
    bom,
    candidates: scored.slice(0, 4),
  };
}

class ByteWriter {
  private buf: Uint8Array;
  private len = 0;

  constructor(initialCapacity: number) {
    this.buf = new Uint8Array(Math.max(16, initialCapacity));
  }

  private ensure(extra: number): void {
    const needed = this.len + extra;
    if (needed <= this.buf.length) return;
    let nextCap = this.buf.length;
    while (nextCap < needed) nextCap *= 2;
    const next = new Uint8Array(nextCap);
    next.set(this.buf.subarray(0, this.len));
    this.buf = next;
  }

  pushByte(b: number): void {
    this.ensure(1);
    this.buf[this.len++] = b;
  }

  pushAscii(str: string): void {
    this.ensure(str.length);
    for (let i = 0; i < str.length; i++) {
      this.buf[this.len++] = str.charCodeAt(i) & 0x7f;
    }
  }

  finish(): Uint8Array {
    return this.len === this.buf.length ? this.buf : this.buf.slice(0, this.len);
  }
}

function applyUnmappableFallback(out: ByteWriter, cp: number, fallback: FallbackStrategy): void {
  if (fallback === 'strip') return;
  if (fallback === 'replace') {
    out.pushByte(0x3f); // '?'
    return;
  }
  if (fallback === 'entity') {
    out.pushAscii(`&#x${cp.toString(16).toUpperCase()};`);
    return;
  }
  // 'escape'
  if (cp <= 0xffff) {
    out.pushAscii(`\\u${cp.toString(16).toUpperCase().padStart(4, '0')}`);
  } else {
    out.pushAscii(`\\u{${cp.toString(16).toUpperCase()}}`);
  }
}

function countCodePoints(text: string): number {
  let count = 0;
  for (let i = 0; i < text.length;) {
    const cp = text.codePointAt(i) ?? 0;
    count++;
    i += cp > 0xffff ? 2 : 1;
  }
  return count;
}

/** Encode a JavaScript string into the requested target charset. */
export function encodeText(
  text: string,
  target: TargetEncodingId,
  fallback: FallbackStrategy = 'replace',
): EncodeResult {
  if (target === 'utf-8' || target === 'utf-8-bom') {
    const body = new TextEncoder().encode(text);
    if (target === 'utf-8') {
      return { bytes: body, unmappableCount: 0, bomLength: 0 };
    }
    const out = new Uint8Array(3 + body.length);
    out[0] = 0xef;
    out[1] = 0xbb;
    out[2] = 0xbf;
    out.set(body, 3);
    return { bytes: out, unmappableCount: 0, bomLength: 3 };
  }

  if (
    target === 'utf-16le' ||
    target === 'utf-16le-bom' ||
    target === 'utf-16be' ||
    target === 'utf-16be-bom'
  ) {
    const littleEndian = target === 'utf-16le' || target === 'utf-16le-bom';
    const withBom = target === 'utf-16le-bom' || target === 'utf-16be-bom';
    const bomLen = withBom ? 2 : 0;
    const out = new Uint8Array(bomLen + text.length * 2);
    const view = new DataView(out.buffer);
    if (withBom) {
      out[0] = littleEndian ? 0xff : 0xfe;
      out[1] = littleEndian ? 0xfe : 0xff;
    }
    for (let i = 0; i < text.length; i++) {
      view.setUint16(bomLen + i * 2, text.charCodeAt(i), littleEndian);
    }
    return { bytes: out, unmappableCount: 0, bomLength: bomLen };
  }

  if (target === 'utf-32le-bom' || target === 'utf-32be-bom') {
    const littleEndian = target === 'utf-32le-bom';
    const cpCount = countCodePoints(text);
    const out = new Uint8Array(4 + cpCount * 4);
    const view = new DataView(out.buffer);
    if (littleEndian) {
      out[0] = 0xff;
      out[1] = 0xfe;
      out[2] = 0x00;
      out[3] = 0x00;
    } else {
      out[0] = 0x00;
      out[1] = 0x00;
      out[2] = 0xfe;
      out[3] = 0xff;
    }
    let offset = 4;
    for (let i = 0; i < text.length;) {
      const cp = text.codePointAt(i) ?? 0;
      view.setUint32(offset, cp, littleEndian);
      offset += 4;
      i += cp > 0xffff ? 2 : 1;
    }
    return { bytes: out, unmappableCount: 0, bomLength: 4 };
  }

  if (target === 'ascii') {
    const out = new ByteWriter(text.length);
    let unmappable = 0;
    for (let i = 0; i < text.length;) {
      const cp = text.codePointAt(i) ?? 0;
      i += cp > 0xffff ? 2 : 1;
      if (cp <= 0x7f) {
        out.pushByte(cp);
      } else {
        unmappable++;
        applyUnmappableFallback(out, cp, fallback);
      }
    }
    return { bytes: out.finish(), unmappableCount: unmappable, bomLength: 0 };
  }

  // Single-byte legacy encoding
  const map = getSingleByteReverseMap(target);
  const out = new ByteWriter(text.length);
  let unmappable = 0;
  for (let i = 0; i < text.length;) {
    const cp = text.codePointAt(i) ?? 0;
    i += cp > 0xffff ? 2 : 1;
    const mapped = map.get(cp);
    if (mapped !== undefined) {
      out.pushByte(mapped);
    } else {
      unmappable++;
      applyUnmappableFallback(out, cp, fallback);
    }
  }
  return { bytes: out.finish(), unmappableCount: unmappable, bomLength: 0 };
}

/** Count lines, characters, and line-ending style. */
export function analyzeTextStats(text: string): TextStats {
  let crlf = 0;
  let lf = 0;
  let cr = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    if (c === 13) {
      if (text.charCodeAt(i + 1) === 10) {
        crlf++;
        i++;
      } else {
        cr++;
      }
    } else if (c === 10) {
      lf++;
    }
  }
  const totalBreaks = crlf + lf + cr;
  const styles = (crlf > 0 ? 1 : 0) + (lf > 0 ? 1 : 0) + (cr > 0 ? 1 : 0);
  let eol: EolStyle = 'none';
  if (styles > 1) eol = 'mixed';
  else if (crlf > 0) eol = 'crlf';
  else if (lf > 0) eol = 'lf';
  else if (cr > 0) eol = 'cr';

  return {
    lines: text.length === 0 ? 0 : totalBreaks + 1,
    chars: countCodePoints(text),
    eol,
  };
}

/** Format byte array into uppercase hex tokens for inspection. */
export function formatHexPreview(bytes: Uint8Array, limit = 64): string[] {
  const count = Math.min(bytes.length, limit);
  const tokens: string[] = [];
  for (let i = 0; i < count; i++) {
    tokens.push((bytes[i] ?? 0).toString(16).toUpperCase().padStart(2, '0'));
  }
  return tokens;
}

/** Format byte count into human-readable B / KB / MB. */
export function formatByteSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/** Build clean output filename preserving extension. */
export function buildOutputFilename(inputName: string, target: TargetEncodingId): string {
  const clean = inputName.trim() || 'converted.txt';
  const dot = clean.lastIndexOf('.');
  const suffix = target.replace(/[^a-z0-9]+/gi, '');
  if (dot > 0 && dot < clean.length - 1) {
    return `${clean.slice(0, dot)}-${suffix}${clean.slice(dot)}`;
  }
  return `${clean}-${suffix}.txt`;
}

/** Reverse-encode a string into a single-byte charset if every code point is representable. */
function tryStrictSingleByteEncode(text: string, enc: SingleByteEncoding): Uint8Array | null {
  const map = getSingleByteReverseMap(enc);
  const bytes = new Uint8Array(text.length);
  let idx = 0;
  for (let i = 0; i < text.length;) {
    const cp = text.codePointAt(i) ?? 0;
    i += cp > 0xffff ? 2 : 1;
    const b = map.get(cp);
    if (b === undefined) return null;
    if (idx >= bytes.length) return null;
    bytes[idx++] = b;
  }
  return bytes.subarray(0, idx);
}

const MOJIBAKE_MARKER_RE =
  /(?:Ã[\u0080-\u00BF]|Â[\u0080-\u00BF]|â€[˜™œ ¦“”–—•]|â‚¬|ï»¿|Ð[\u0080-\u00BF]|Ñ[\u0080-\u00BF])/g;

function countMojibakeMarkers(str: string): number {
  const matches = str.match(MOJIBAKE_MARKER_RE);
  return matches ? matches.length : 0;
}

function countNonAsciiReadable(str: string): number {
  let count = 0;
  for (let i = 0; i < str.length;) {
    const cp = str.codePointAt(i) ?? 0;
    i += cp > 0xffff ? 2 : 1;
    if (
      (cp >= 0x00c0 && cp <= 0x024f) ||
      (cp >= 0x0400 && cp <= 0x04ff) ||
      (cp >= 0x2010 && cp <= 0x203a) ||
      cp === 0x20ac ||
      (cp >= 0x3040 && cp <= 0x9fff) ||
      cp >= 0x1f300
    ) {
      count++;
    }
  }
  return count;
}

function tryUtf8RecoverPass(text: string, wrongEnc: SingleByteEncoding): string | null {
  const raw = tryStrictSingleByteEncode(text, wrongEnc);
  if (!raw) return null;
  try {
    let decoded = new TextDecoder('utf-8', { fatal: true }).decode(raw);
    // Strip stray decoded BOM character if the original text started with ï»¿
    if (decoded.charCodeAt(0) === 0xfeff) {
      decoded = decoded.slice(1);
    }
    return decoded;
  } catch {
    return null;
  }
}

/** Detect and rank reversible mojibake hypotheses for pasted text. */
export function analyzeMojibake(text: string): MojibakeCandidate[] {
  if (!text || text.trim().length === 0) return [];
  // Pure ASCII cannot have mojibake
  let hasNonAscii = false;
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) > 0x7f) {
      hasNonAscii = true;
      break;
    }
  }
  if (!hasNonAscii) return [];

  const originalMarkers = countMojibakeMarkers(text);
  const originalCodePoints = countCodePoints(text);
  const results: MojibakeCandidate[] = [];
  const seenOutputs = new Set<string>();

  const pushIfValid = (
    id: MojibakePatternId,
    label: string,
    repaired: string | null,
    bonus = 0,
  ) => {
    if (!repaired || repaired === text || seenOutputs.has(repaired)) return;
    if (repaired.includes('\uFFFD')) return;
    // Reject outputs introducing ASCII/C1 control characters
    for (let i = 0; i < repaired.length; i++) {
      const c = repaired.charCodeAt(i);
      if ((c < 0x20 && c !== 0x09 && c !== 0x0a && c !== 0x0d) || (c >= 0x80 && c <= 0x9f)) {
        return;
      }
    }
    const newMarkers = countMojibakeMarkers(repaired);
    const lengthDrop = Math.max(0, originalCodePoints - countCodePoints(repaired));
    const markersResolved = Math.max(0, originalMarkers - newMarkers);
    const readable = countNonAsciiReadable(repaired);
    const score = markersResolved * 30 + lengthDrop * 12 + readable * 4 + bonus - newMarkers * 45;
    if (score <= 0) return;

    seenOutputs.add(repaired);
    results.push({
      id,
      label,
      repaired,
      score,
      sequencesFixed: Math.max(markersResolved, lengthDrop),
    });
  };

  // Single-pass UTF-8 read as legacy 8-bit encodings
  const passCp1252 = tryUtf8RecoverPass(text, 'windows-1252');
  pushIfValid('utf8-as-cp1252', s.patternUtf8AsCp1252, passCp1252, 12);

  const passLatin1 = tryUtf8RecoverPass(text, 'iso-8859-1');
  pushIfValid('utf8-as-latin1', s.patternUtf8AsLatin1, passLatin1, 10);

  const passCp1251 = tryUtf8RecoverPass(text, 'windows-1251');
  pushIfValid('utf8-as-cp1251', s.patternUtf8AsCp1251, passCp1251, 8);

  const passCp1250 = tryUtf8RecoverPass(text, 'windows-1250');
  pushIfValid('utf8-as-cp1250', s.patternUtf8AsCp1250, passCp1250, 6);

  // Double-encoded UTF-8 (2 passes)
  if (passCp1252 && passCp1252 !== text) {
    const second = tryUtf8RecoverPass(passCp1252, 'windows-1252');
    pushIfValid('double-utf8-cp1252', s.patternDoubleUtf8Cp1252, second, 20);
  }
  if (passLatin1 && passLatin1 !== text) {
    const second = tryUtf8RecoverPass(passLatin1, 'iso-8859-1');
    pushIfValid('double-utf8-latin1', s.patternDoubleUtf8Latin1, second, 18);
  }

  // Legacy Cyrillic Windows-1251 misread as Western Windows-1252 or ISO-8859-1
  const rawAsCp1252 = tryStrictSingleByteEncode(text, 'windows-1252');
  if (rawAsCp1252) {
    const cyr = decodeBytes(rawAsCp1252, 'windows-1251').text;
    let cyrCount = 0;
    for (let i = 0; i < cyr.length; i++) {
      const c = cyr.charCodeAt(i);
      if (c >= 0x0410 && c <= 0x044f) cyrCount++;
    }
    if (cyrCount >= 3 && originalMarkers === 0) {
      pushIfValid('cp1251-as-cp1252', s.patternCp1251AsCp1252, cyr, cyrCount * 6);
    }
  }

  results.sort((a, b) => b.score - a.score);
  return results;
}

/** Deterministic binary sample generator (all built in-memory with zero external fixtures). */
export function buildSampleFile(id: SampleSpec['id']): SampleSpec {
  if (id === 'win1252') {
    const encoded = encodeText(s.sampleCsvBody, 'windows-1252', 'replace');
    return {
      id: 'win1252',
      filename: 'menu-prices.csv',
      bytes: encoded.bytes,
    };
  }

  if (id === 'utf16') {
    const encoded = encodeText(s.sampleUtf16Body, 'utf-16le-bom', 'replace');
    return {
      id: 'utf16',
      filename: 'release-notes.txt',
      bytes: encoded.bytes,
    };
  }

  // Genuine Shift_JIS bytes for: "日本語テキスト\n東京タワー - 2026\nこんにちは、世界！"
  const shiftJisBytes = new Uint8Array([
    0x93, 0xfa, 0x96, 0x7b, 0x8c, 0xea, 0x83, 0x65, 0x83, 0x4c, 0x83, 0x58, 0x83, 0x67, 0x0a, 0x93,
    0x8c, 0x8b, 0x9e, 0x83, 0x5e, 0x83, 0x8f, 0x81, 0x5b, 0x20, 0x2d, 0x20, 0x32, 0x30, 0x32, 0x36,
    0x0a, 0x82, 0xb1, 0x82, 0xf1, 0x82, 0xc9, 0x82, 0xbf, 0x82, 0xcd, 0x81, 0x41, 0x90, 0xa2, 0x8a,
    0x45, 0x81, 0x49,
  ]);
  return {
    id: 'shiftjis',
    filename: 'tokyo-note.txt',
    bytes: shiftJisBytes,
  };
}

/** Deterministic mojibake samples for the Fix Mojibake tab. */
export const MOJIBAKE_SAMPLES = {
  cp1252: s.sampleMojibakeCp1252,
  doubleUtf8: s.sampleMojibakeDouble,
  cyrillic: s.sampleMojibakeCyrillic,
} as const;
