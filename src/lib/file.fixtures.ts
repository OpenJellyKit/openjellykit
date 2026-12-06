/**
 * Minimal files built from bytes, for the detector's and the facts readers'
 * tests. Each is the smallest thing that is honestly the format it claims.
 * Test support only: nothing in the site imports this.
 */

type Part = string | readonly number[] | Uint8Array;

export function bytes(...parts: Part[]): Uint8Array<ArrayBuffer> {
  const chunks = parts.map((part) =>
    typeof part === 'string'
      ? Uint8Array.from(part, (char) => char.charCodeAt(0) & 0xff)
      : Uint8Array.from(part),
  );
  const out = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

export function fileOf(name: string, content: Part, type = ''): File {
  return new File([bytes(content)], name, { type });
}

export function textFile(name: string, text: string, type = ''): File {
  return new File([text], name, { type });
}

export const le16 = (value: number) => [value & 0xff, (value >> 8) & 0xff];
export const le32 = (value: number) => [...le16(value & 0xffff), ...le16((value >>> 16) & 0xffff)];
export const be16 = (value: number) => [(value >> 8) & 0xff, value & 0xff];
export const be32 = (value: number) => [...be16((value >>> 16) & 0xffff), ...be16(value & 0xffff)];

function pngChunk(type: string, data: readonly number[]): number[] {
  return [...be32(data.length), ...bytes(type), ...data, 0, 0, 0, 0];
}

/** A PNG header with the given size and colour type, and any extra chunks before the image data. */
export function png(
  width: number,
  height: number,
  options: { colorType?: number; chunks?: [string, number[]][] } = {},
): Uint8Array<ArrayBuffer> {
  return bytes(
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    pngChunk('IHDR', [...be32(width), ...be32(height), 8, options.colorType ?? 2, 0, 0, 0]),
    ...(options.chunks ?? []).map(([type, data]) => pngChunk(type, data)),
    pngChunk('IDAT', [0]),
    pngChunk('IEND', []),
  );
}

/** A TIFF directory (little-endian) with the given short or long tags. */
export function tiff(tags: [tag: number, value: number][], nextDirectory = 0): number[] {
  return [
    ...bytes('II'),
    ...le16(42),
    ...le32(8),
    ...le16(tags.length),
    ...tags.flatMap(([tag, value]) => [...le16(tag), ...le16(4), ...le32(1), ...le32(value)]),
    ...le32(nextDirectory),
  ];
}

/** A JPEG with a frame header, and an EXIF block when `exif` tags are given. */
export function jpeg(
  width: number,
  height: number,
  exif?: [tag: number, value: number][],
): Uint8Array<ArrayBuffer> {
  const exifBlock = exif ? [...bytes('Exif'), 0, 0, ...tiff(exif)] : null;
  return bytes(
    [0xff, 0xd8],
    [0xff, 0xe0, ...be16(16), ...bytes('JFIF'), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0],
    exifBlock ? [0xff, 0xe1, ...be16(exifBlock.length + 2), ...exifBlock] : [],
    [0xff, 0xc0, ...be16(11), 8, ...be16(height), ...be16(width), 1, 1, 0x11, 0],
    [0xff, 0xda, ...be16(2), 0xff, 0xd9],
  );
}

/** A GIF89a with `frames` one-pixel images. */
export function gif(width: number, height: number, frames: number): Uint8Array<ArrayBuffer> {
  const image = [0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x44, 1, 0];
  return bytes(
    'GIF89a',
    [...le16(width), ...le16(height), 0x80, 0, 0],
    [0, 0, 0, 255, 255, 255],
    ...Array.from({ length: frames }, () => [0x21, 0xf9, 4, 0, 5, 0, 0, 0, ...image]),
    [0x3b],
  );
}

export function webpExtended(
  width: number,
  height: number,
  flags: number,
): Uint8Array<ArrayBuffer> {
  const size = (value: number) => [value & 0xff, (value >> 8) & 0xff, (value >> 16) & 0xff];
  return bytes(
    'RIFF',
    le32(22),
    'WEBP',
    'VP8X',
    le32(10),
    [flags, 0, 0, 0],
    size(width - 1),
    size(height - 1),
  );
}

/** An ISO media file (`ftyp` box) with a major brand, compatible brands and optional extra bytes. */
export function isoMedia(
  major: string,
  compatible: string[] = [],
  extra: Part[] = [],
): Uint8Array<ArrayBuffer> {
  const brands = [major, '\0\0\0\0', ...compatible].join('');
  return bytes(be32(8 + brands.length), 'ftyp', brands, ...extra);
}

export type ZipEntry = { name: string; data?: string; encrypted?: boolean };

/** A ZIP archive with stored (uncompressed) entries and a proper table of contents. */
export function zip(entries: ZipEntry[]): Uint8Array<ArrayBuffer> {
  const local: number[] = [];
  const directory: number[] = [];
  for (const entry of entries) {
    const name = [...bytes(entry.name)];
    const data = [...bytes(entry.data ?? '')];
    const flags = entry.encrypted ? 1 : 0;
    const offset = local.length;
    const common = [
      ...le16(flags),
      ...le16(0),
      ...le32(0),
      ...le32(0),
      ...le32(data.length),
      ...le32(data.length),
      ...le16(name.length),
      ...le16(0),
    ];
    local.push(0x50, 0x4b, 3, 4, ...le16(20), ...common, ...name, ...data);
    directory.push(
      0x50,
      0x4b,
      1,
      2,
      ...le16(20),
      ...le16(20),
      ...common,
      ...le16(0),
      ...le16(0),
      ...le16(0),
      ...le32(0),
      ...le32(offset),
      ...name,
    );
  }
  return bytes(local, directory, [
    0x50,
    0x4b,
    5,
    6,
    ...le16(0),
    ...le16(0),
    ...le16(entries.length),
    ...le16(entries.length),
    ...le32(directory.length),
    ...le32(local.length),
    ...le16(0),
  ]);
}

/** A PDF small enough to read at a glance, with the given objects between header and trailer. */
export function pdf(body: string, version = '1.7'): string {
  return `%PDF-${version}\n%âãÏÓ\n${body}\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n`;
}

export function wav(seconds: number, channels = 2, sampleRate = 8000): Uint8Array<ArrayBuffer> {
  const byteRate = sampleRate * channels * 2;
  const dataBytes = Math.round(seconds * byteRate);
  return bytes(
    'RIFF',
    le32(36 + dataBytes),
    'WAVE',
    'fmt ',
    le32(16),
    le16(1),
    le16(channels),
    le32(sampleRate),
    le32(byteRate),
    le16(channels * 2),
    le16(16),
    'data',
    le32(dataBytes),
  );
}

/**
 * Stands in for a file of any size without holding it: every byte is zero
 * except what `head` supplies, and each read is recorded.
 */
export function sparseFile(name: string, size: number, head: Uint8Array = new Uint8Array(0)) {
  const reads: [start: number, end: number][] = [];
  return {
    name,
    size,
    type: '',
    reads,
    bytesRead: () => reads.reduce((total, [start, end]) => total + (end - start), 0),
    slice(start = 0, end = size) {
      return {
        arrayBuffer: async () => {
          reads.push([start, end]);
          const out = new Uint8Array(end - start);
          if (start < head.length) out.set(head.subarray(start, Math.min(end, head.length)));
          return out.buffer;
        },
      };
    },
  };
}
