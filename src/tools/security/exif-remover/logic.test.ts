import { describe, expect, it } from 'vitest';
import { readMetadata } from '@/engines/image-metadata';
import { ToolError } from '@/lib/errors';
import { cleanImage, describeMetadata } from './logic';
import type { Options } from './options';
import { s } from './strings';

const enc = (text: string) => new TextEncoder().encode(text);

function concat(...parts: (Uint8Array | number[])[]): Uint8Array<ArrayBuffer> {
  const arrays = parts.map((p) => (p instanceof Uint8Array ? p : Uint8Array.from(p)));
  const out = new Uint8Array(arrays.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of arrays) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

const segment = (marker: number, data: Uint8Array) =>
  concat([0xff, marker, (data.length + 2) >> 8, (data.length + 2) & 0xff], data);

/** Big-endian TIFF with Orientation 6 and a GPS latitude of 51.5 N. */
function tiff(): Uint8Array {
  // IFD0: Orientation, GPS pointer. GPS IFD: LatitudeRef, Latitude.
  const out = new Uint8Array(8 + 2 + 24 + 4 + 2 + 24 + 4 + 24);
  const v = new DataView(out.buffer);
  out.set([0x4d, 0x4d, 0, 42]);
  v.setUint32(4, 8);
  v.setUint16(8, 2);
  v.setUint16(10, 0x0112);
  v.setUint16(12, 3);
  v.setUint32(14, 1);
  v.setUint16(18, 6);
  v.setUint16(22, 0x8825);
  v.setUint16(24, 4);
  v.setUint32(26, 1);
  v.setUint32(30, 38);
  v.setUint32(34, 0);
  v.setUint16(38, 2);
  v.setUint16(40, 1);
  v.setUint16(42, 2);
  v.setUint32(44, 2);
  out.set([0x4e, 0], 48);
  v.setUint16(52, 2);
  v.setUint16(54, 5);
  v.setUint32(56, 3);
  v.setUint32(60, 68);
  v.setUint32(64, 0);
  [51, 1, 30, 1, 0, 1].forEach((n, i) => v.setUint32(68 + i * 4, n));
  return out;
}

const JPEG = concat(
  [0xff, 0xd8],
  segment(0xe1, concat(enc('Exif\0\0'), tiff())),
  segment(0xfe, enc('Shot at 12 Elm Street by Zoë 東京')),
  segment(0xe2, concat(enc('ICC_PROFILE\0'), [1, 1, 7])),
  [0xff, 0xda, 0, 8, 1, 1, 0, 0, 0x3f, 0, 0x11, 0x22, 0xff, 0xd9],
);

const KEEP: Options = { keepOrientation: true, keepColorProfile: true };

describe('describeMetadata', () => {
  it('names the kinds of metadata a file holds', () => {
    expect(describeMetadata(JPEG)).toBe(s.found([s.kindExif, s.kindComment].join(s.listJoin)));
  });
  it('says when there is nothing to remove', () => {
    expect(
      describeMetadata(cleanImage(JPEG, { keepOrientation: false, keepColorProfile: true })),
    ).toBe(s.clean);
  });
  it('refuses files that are not photos', () => {
    expect(() => describeMetadata(enc('GIF89a'))).toThrow(ToolError);
  });
});

describe('cleanImage', () => {
  it('removes the location and comment but keeps rotation and colour by default', async () => {
    const before = await readMetadata(JPEG);
    expect(before.tags.some((t) => t.group === 'gps')).toBe(true);
    const cleaned = cleanImage(JPEG, KEEP);
    const after = await readMetadata(cleaned);
    expect(after.tags.some((t) => t.group === 'gps')).toBe(false);
    expect(after.orientation).toBe(6);
    expect(after.tags.some((t) => t.name === 'Comment')).toBe(false);
    expect(new TextDecoder().decode(cleaned)).toContain('ICC_PROFILE');
    // The picture data is copied byte for byte.
    expect(cleaned.subarray(-14)).toEqual(JPEG.subarray(-14));
  });

  it('honours each option', async () => {
    const bare = cleanImage(JPEG, { keepOrientation: false, keepColorProfile: false });
    expect((await readMetadata(bare)).orientation).toBeNull();
    expect(new TextDecoder().decode(bare)).not.toContain('ICC_PROFILE');
    expect(bare).toEqual(
      concat([0xff, 0xd8], [0xff, 0xda, 0, 8, 1, 1, 0, 0, 0x3f, 0, 0x11, 0x22, 0xff, 0xd9]),
    );
  });

  it('refuses HEIC and empty files with the reason', () => {
    const heic = concat([0, 0, 0, 24], enc('ftypheic'), new Uint8Array(16));
    expect(() => cleanImage(heic, KEEP)).toThrow(/Convert HEIC or TIFF/);
    expect(() => cleanImage(new Uint8Array(0), KEEP)).toThrow(ToolError);
  });
});
