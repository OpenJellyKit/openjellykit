import { base64ToBytes } from '@/engines/base64';
import {
  FORMAT_LABEL,
  MIME_OF,
  sniffImageType,
  type ImageFormat,
  type SniffResult,
} from '@/engines/image-canvas';
import { isSvgRoot, readRootTag } from '@/engines/svg-document';
import { ToolError } from '@/lib/errors';
import type { Readout, ReadoutRow, ReadoutSection } from '@/lib/readout';
import { code } from '@/lib/strings';
import { s } from './strings';

/** The file extension each format is saved with. */
export const EXTENSION: Readonly<Record<ImageFormat, string>> = {
  jpeg: 'jpg',
  png: 'png',
  gif: 'gif',
  webp: 'webp',
  avif: 'avif',
  heic: 'heic',
  tiff: 'tiff',
  bmp: 'bmp',
  ico: 'ico',
  svg: 'svg',
  jxl: 'jxl',
};

/** Other names data URIs use for a format, so that they are not reported as a mismatch. */
const ALIASES: Readonly<Record<string, ImageFormat>> = {
  'image/jpg': 'jpeg',
  'image/pjpeg': 'jpeg',
  'image/x-png': 'png',
  'image/vnd.microsoft.icon': 'ico',
  'image/ico': 'ico',
  'image/x-ms-bmp': 'bmp',
  'image/x-bmp': 'bmp',
  'image/tif': 'tiff',
  'image/x-tiff': 'tiff',
  'image/heif': 'heic',
  'image/svg': 'svg',
};

export type Unwrapped = {
  /** The Base64 (or, for a percent-encoded data URI, the decoded bytes). */
  payload: string | Uint8Array;
  /** The media type a data URI declares, lower-cased, or null. */
  declared: string | null;
};

/**
 * Takes what was pasted apart: a data URI (also inside CSS `url(…)` or quotes) or bare Base64.
 * The declared type is kept only to compare with what the bytes are.
 */
export function unwrap(text: string): Unwrapped {
  let value = text.trim();
  const url = /^url\(\s*([\s\S]*?)\s*\)\s*;?$/i.exec(value);
  if (url) value = url[1] ?? '';
  const quoted = /^(["'])([\s\S]*)\1$/.exec(value);
  if (quoted) value = (quoted[2] ?? '').trim();
  if (!/^data:/i.test(value)) return { payload: value, declared: null };
  const comma = value.indexOf(',');
  if (comma < 0) throw new ToolError(s.badDataUri, { detail: s.badDataUriDetail });
  const header = value.slice(5, comma).replace(/\s+/g, '');
  const body = value.slice(comma + 1);
  const parts = header.split(';');
  const declared = (parts[0] ?? '').toLowerCase() || null;
  const isBase64 = parts.slice(1).some((part) => part.toLowerCase() === 'base64');
  if (!isBase64) return { payload: percentBytes(body), declared };
  // A data URI is URL text, so its Base64 may arrive with + / = escaped as %2B %2F %3D.
  const unescaped = body.replace(/%([0-9a-f]{2})/gi, (_, hex: string) =>
    String.fromCharCode(parseInt(hex, 16)),
  );
  return { payload: unescaped, declared };
}

/**
 * The bytes a percent-encoded data URI stands for: each %XX is one byte, as in any URL, so binary
 * escapes such as %89 survive; every other character is its UTF-8.
 */
function percentBytes(body: string): Uint8Array {
  const parts: Uint8Array[] = [];
  const encoder = new TextEncoder();
  let length = 0;
  for (const [whole, escapes] of body.matchAll(/((?:%[0-9a-f]{2})+)|[^%]+|%/gi)) {
    if (whole === '%') throw new ToolError(s.badPercent);
    const part = escapes
      ? Uint8Array.from(escapes.slice(1).split('%'), (hex) => parseInt(hex, 16))
      : encoder.encode(whole);
    parts.push(part);
    length += part.length;
  }
  const bytes = new Uint8Array(length);
  let at = 0;
  for (const part of parts) {
    bytes.set(part, at);
    at += part.length;
  }
  return bytes;
}

export type Decoded = {
  bytes: Uint8Array<ArrayBuffer>;
  format: ImageFormat;
  mime: string;
  label: string;
  extension: string;
  width?: number;
  height?: number;
  animated: boolean;
  /** The type a data URI declared, if any. */
  declared: string | null;
  /** The declared type names a different format from the bytes. */
  mismatch: boolean;
  /** The data URI held percent-encoded text rather than Base64. */
  percentEncoded: boolean;
};

function textStart(bytes: Uint8Array): string | null {
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, 200));
    // Control characters other than line breaks and tabs mean bytes, not text.
    if (/[\u0000-\u0008\u000e-\u001f]/.test(text)) return null;
    const flat = text.replace(/\s+/g, ' ').trim();
    if (!flat) return null;
    return flat.length > 40 ? `${flat.slice(0, 40)}…` : flat;
  } catch {
    return null;
  }
}

/** The format a declared media type names, or null when it names none this tool knows. */
export function formatOfType(type: string): ImageFormat | null {
  const alias = ALIASES[type];
  if (alias) return alias;
  return (Object.keys(MIME_OF) as ImageFormat[]).find((format) => MIME_OF[format] === type) ?? null;
}

/** Markup is read this far at most to find its first element. */
const MARKUP_SCAN_BYTES = 1024 * 1024;

/** Whether the bytes are text whose first element, after any prolog, comments and doctype, is `<svg>`. */
function hasSvgRoot(bytes: Uint8Array): boolean {
  const text = new TextDecoder().decode(bytes.subarray(0, MARKUP_SCAN_BYTES));
  try {
    return isSvgRoot(readRootTag(text));
  } catch {
    return false;
  }
}

/**
 * The format from the bytes. Markup counts as SVG only when its first element is `<svg>`: an
 * HTML page or another XML document with an SVG inside is not an SVG image, and an SVG behind a
 * long comment still is.
 */
function recognise(bytes: Uint8Array): SniffResult | null {
  const sniffed = sniffImageType(bytes);
  if (sniffed && sniffed.format !== 'svg') return sniffed;
  if (!hasSvgRoot(bytes)) return null;
  return sniffed ?? { format: 'svg', mime: MIME_OF.svg, animated: false };
}

/**
 * Decodes pasted Base64 or a data URI and recognises the image from its bytes, never from the
 * declared type. Throws a `ToolError`, in words, for text that is not Base64 and for bytes that
 * are not an image. Returns null for empty input.
 */
export function decodeImageText(text: string): Decoded | null {
  if (!text.trim()) return null;
  const { payload, declared } = unwrap(text);
  const percentEncoded = typeof payload !== 'string';
  const bytes = typeof payload === 'string' ? base64ToBytes(payload) : new Uint8Array(payload);
  if (bytes.length === 0) throw new ToolError(s.empty, { detail: s.emptyDetail });
  const sniffed = recognise(bytes);
  if (!sniffed) {
    const start = textStart(bytes);
    throw new ToolError(s.notImage(bytes.length), {
      detail: start === null ? s.notImageBinary : s.notImageText(start),
    });
  }
  const declaredFormat = declared ? formatOfType(declared) : null;
  return {
    bytes,
    format: sniffed.format,
    mime: sniffed.mime,
    label: FORMAT_LABEL[sniffed.format],
    extension: EXTENSION[sniffed.format],
    ...(sniffed.width && sniffed.height ? { width: sniffed.width, height: sniffed.height } : {}),
    animated: sniffed.animated,
    declared,
    mismatch: declared !== null && declaredFormat !== sniffed.format,
    percentEncoded,
  };
}

/** The name the image is saved under. */
export function fileName(decoded: Pick<Decoded, 'extension'>): string {
  return code`image.${decoded.extension}`;
}

/**
 * What was decoded. `shown` is what the browser drew: its size, used when the header gives none
 * (SVG), or 'failed' when it could not draw the image.
 */
export function describeDecoded(
  decoded: Decoded,
  shown: { width: number; height: number } | 'failed' | null = null,
): Readout {
  const drawn = shown && shown !== 'failed' && shown.width > 0 && shown.height > 0 ? shown : null;
  const width = decoded.width ?? drawn?.width;
  const height = decoded.height ?? drawn?.height;
  const noSize = shown === 'failed' ? s.notDrawn : shown ? s.noIntrinsicSize : s.unknownSize;
  const rows: ReadoutRow[] = [
    { label: s.format, value: decoded.label },
    {
      label: s.dimensions,
      value: width && height ? s.pixels(width, height) : noSize,
    },
    { label: s.size, value: s.bytes(decoded.bytes.length) },
  ];
  if (decoded.declared) {
    rows.push({
      label: s.declared,
      value: decoded.declared,
      mono: true,
      ...(decoded.mismatch ? { tone: 'warn' as const } : {}),
    });
  }
  if (['gif', 'png', 'webp', 'avif'].includes(decoded.format)) {
    rows.push({ label: s.frames, value: decoded.animated ? s.animated : s.still });
  }
  const notes: ReadoutSection[] = [];
  if (decoded.mismatch && decoded.declared) {
    notes.push({ kind: 'note', tone: 'warn', text: s.mismatch(decoded.declared, decoded.label) });
  }
  if (decoded.percentEncoded) notes.push({ kind: 'note', tone: 'info', text: s.urlEncoded });
  if (decoded.format === 'svg') notes.push({ kind: 'note', tone: 'info', text: s.svgNote });
  return {
    summary: {
      tone: decoded.mismatch ? 'warn' : 'ok',
      text: s.summary(decoded.label, decoded.bytes.length),
    },
    sections: [{ kind: 'rows', rows }, ...notes],
  };
}
