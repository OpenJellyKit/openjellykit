/* eslint-disable toolbox/no-hardcoded-strings -- every string here is an EXIF, XMP, IPTC or PNG field name, not text anyone reads. */
import { ToolError } from '@/lib/errors';
import { code } from '@/lib/strings';
import {
  blocksOf,
  detectContainer,
  exifTiff,
  type Block,
  type BlockKind,
  type ImageContainer,
} from './containers';
import { s } from './strings';
import { readOrientation } from './tiff';

export type TagGroup = 'ifd0' | 'exif' | 'gps' | 'ifd1' | 'xmp' | 'iptc' | 'png' | 'jpeg';
/** One field as stored in the file. `value` is null when it cannot be shown as text. */
export type Tag = { group: TagGroup; name: string; value: string | null };

export type PhotoMetadata = {
  container: ImageContainer;
  gps: { latitude: number; longitude: number; altitude: number | null } | null;
  device: {
    make: string | null;
    model: string | null;
    lens: string | null;
    software: string | null;
    serial: string | null;
  };
  times: { taken: string | null; digitized: string | null; modified: string | null };
  owner: { artist: string | null; copyright: string | null; owner: string | null };
  orientation: number | null;
  hasThumbnail: boolean;
  /** Kinds of metadata block found in the file's structure (JPEG, PNG and WebP only). */
  blocks: BlockKind[];
  tags: Tag[];
};

const MAX_VALUE_CHARS = 400;
const GROUPS: TagGroup[] = ['ifd0', 'exif', 'gps', 'ifd1', 'xmp', 'iptc'];

function show(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string') return value.slice(0, MAX_VALUE_CHARS).replace(/\0+$/, '');
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value instanceof Uint8Array || value instanceof ArrayBuffer) return null;
  if (Array.isArray(value)) {
    const parts = value.map(show);
    return parts.every((p) => p !== null) ? parts.join(', ').slice(0, MAX_VALUE_CHARS) : null;
  }
  if (typeof value === 'object') {
    try {
      return JSON.stringify(value).slice(0, MAX_VALUE_CHARS);
    } catch {
      return null;
    }
  }
  return null;
}

function toDegrees(value: unknown, ref: unknown): number | null {
  let degrees: number | null = null;
  if (typeof value === 'number') degrees = value;
  else if (Array.isArray(value) && value.length >= 1 && value.every((v) => typeof v === 'number')) {
    const [d = 0, m = 0, sec = 0] = value as number[];
    degrees = d + m / 60 + sec / 3600;
  }
  if (degrees === null || !Number.isFinite(degrees)) return null;
  if (ref === 'S' || ref === 'W') degrees = -Math.abs(degrees);
  return degrees;
}

function latin1(bytes: Uint8Array): string {
  let out = '';
  for (const b of bytes) out += String.fromCharCode(b);
  return out;
}

/** Text chunks of a PNG: keyword and, when stored uncompressed, the text. */
function pngTextTags(bytes: Uint8Array, blocks: Block[]): Tag[] {
  const tags: Tag[] = [];
  for (const block of blocks) {
    if (block.kind !== 'text' && block.kind !== 'time') continue;
    const data = bytes.subarray(block.start + 8, block.end - 4);
    if (block.label === 'tIME' && data.length === 7) {
      const view = new DataView(data.buffer, data.byteOffset, 7);
      const pad = (n: number) => String(n).padStart(2, '0');
      tags.push({
        group: 'png',
        name: code`tIME`,
        value: code`${view.getUint16(0)}-${pad(data[2] ?? 0)}-${pad(data[3] ?? 0)} ${pad(data[4] ?? 0)}:${pad(data[5] ?? 0)}:${pad(data[6] ?? 0)}`,
      });
      continue;
    }
    const nul = data.indexOf(0);
    if (nul <= 0) continue;
    const name = latin1(data.subarray(0, nul));
    let value: string | null = null;
    if (block.label === 'tEXt') value = latin1(data.subarray(nul + 1));
    if (block.label === 'iTXt' && data[nul + 1] === 0) {
      let at = nul + 3;
      at = data.indexOf(0, at) + 1; // language tag
      at = data.indexOf(0, at) + 1; // translated keyword
      if (at > 0) value = new TextDecoder().decode(data.subarray(at));
    }
    tags.push({
      group: 'png',
      name,
      value: value === null ? null : value.slice(0, MAX_VALUE_CHARS),
    });
  }
  return tags;
}

function jpegCommentTags(bytes: Uint8Array, blocks: Block[]): Tag[] {
  return blocks
    .filter((b) => b.kind === 'comment')
    .map((b) => ({
      group: 'jpeg' as const,
      name: code`Comment`,
      value: new TextDecoder().decode(bytes.subarray(b.start + 4, b.end)).slice(0, MAX_VALUE_CHARS),
    }));
}

type ExifrOutput = Partial<Record<TagGroup, Record<string, unknown>>>;

async function parseWithExifr(input: Uint8Array): Promise<ExifrOutput> {
  const { default: exifr } = await import('exifr');
  try {
    const output: unknown = await exifr.parse(input, {
      tiff: true,
      ifd0: {},
      exif: true,
      gps: true,
      interop: false,
      ifd1: true,
      xmp: true,
      iptc: true,
      icc: false,
      jfif: false,
      ihdr: false,
      makerNote: false,
      userComment: false,
      mergeOutput: false,
      translateKeys: true,
      translateValues: true,
      reviveValues: false,
      sanitize: true,
    });
    return (output ?? {}) as ExifrOutput;
  } catch {
    throw new ToolError(s.unreadable);
  }
}

async function heicOrientation(input: Uint8Array): Promise<number | undefined> {
  const { default: exifr } = await import('exifr');
  try {
    return await exifr.orientation(input);
  } catch {
    return undefined;
  }
}

function find(tags: Tag[], names: string[]): string | null {
  for (const name of names) {
    const tag = tags.find((t) => t.name.toLowerCase() === name.toLowerCase() && t.value);
    if (tag?.value) return tag.value.trim() || null;
  }
  return null;
}

/** Everything a photo says about where, when, with what and by whom it was taken. */
export async function readMetadata(bytes: Uint8Array): Promise<PhotoMetadata> {
  const container = detectContainer(bytes);
  if (!container) throw new ToolError(s.unsupported);
  const blocks = blocksOf(bytes, container) ?? [];

  // exifr does not read WebP, so it is given the TIFF data from the file's EXIF chunk instead.
  let exifrInput: Uint8Array | null = bytes;
  let orientation: number | null = null;
  const tiff = container === 'tiff' ? bytes : exifTiff(bytes, blocks, container);
  if (tiff) orientation = readOrientation(tiff);
  if (container === 'webp') exifrInput = tiff;
  const output = exifrInput ? await parseWithExifr(exifrInput) : {};

  const tags: Tag[] = [];
  for (const group of GROUPS) {
    const section = output[group];
    if (!section || typeof section !== 'object') continue;
    for (const [name, value] of Object.entries(section)) {
      tags.push({ group, name, value: show(value) });
    }
  }
  if (container === 'png') tags.push(...pngTextTags(bytes, blocks));
  if (container === 'jpeg') tags.push(...jpegCommentTags(bytes, blocks));

  const gpsSection = output.gps ?? {};
  const latitude =
    typeof gpsSection.latitude === 'number'
      ? gpsSection.latitude
      : toDegrees(gpsSection.GPSLatitude, gpsSection.GPSLatitudeRef);
  const longitude =
    typeof gpsSection.longitude === 'number'
      ? gpsSection.longitude
      : toDegrees(gpsSection.GPSLongitude, gpsSection.GPSLongitudeRef);
  const altitudeRaw = gpsSection.GPSAltitude;
  const altitude =
    typeof altitudeRaw === 'number' && Number.isFinite(altitudeRaw)
      ? gpsSection.GPSAltitudeRef === 1
        ? -altitudeRaw
        : altitudeRaw
      : null;

  // exifr translates Orientation into words, so HEIC files ask it for the number separately.
  if (container === 'heic') orientation = (await heicOrientation(bytes)) ?? null;
  const ifd1 = output.ifd1;

  return {
    container,
    gps:
      latitude !== null && longitude !== null && !(latitude === 0 && longitude === 0)
        ? { latitude, longitude, altitude }
        : null,
    device: {
      make: find(tags, ['Make']),
      model: find(tags, ['Model']),
      lens: find(tags, ['LensModel', 'Lens', 'LensMake']),
      software: find(tags, ['Software', 'CreatorTool', 'HostComputer']),
      serial: find(tags, [
        'BodySerialNumber',
        'SerialNumber',
        'InternalSerialNumber',
        'LensSerialNumber',
      ]),
    },
    times: {
      taken: find(tags, ['DateTimeOriginal', 'DateCreated']),
      digitized: find(tags, ['CreateDate', 'DateTimeDigitized']),
      modified: find(tags, ['ModifyDate', 'DateTime', 'MetadataDate', 'tIME']),
    },
    owner: {
      artist: find(tags, ['Artist', 'XPAuthor', 'creator', 'Byline', 'Author']),
      copyright: find(tags, ['Copyright', 'rights', 'CopyrightNotice']),
      owner: find(tags, ['OwnerName', 'CameraOwnerName']),
    },
    orientation: typeof orientation === 'number' ? orientation : null,
    hasThumbnail:
      blocks.some((b) => b.kind === 'thumbnail') ||
      Boolean(ifd1 && Object.keys(ifd1).some((k) => /Thumbnail|JPEGInterchange/.test(k))),
    blocks: [
      ...new Set(blocks.map((b) => b.kind).filter((k) => k !== 'image' && k !== 'structure')),
    ],
    tags,
  };
}
