/**
 * Builds small TIFF files for the tests, by hand, so no third-party file is needed. Only what the
 * tests use: SHORT and LONG tags, strips or tiles, either byte order.
 */

export type FixturePage = {
  width: number;
  height: number;
  bitsPerSample: number[];
  photometric: number;
  /** Already compressed with `compression`, one entry per strip or tile. */
  strips: Uint8Array[];
  compression?: number;
  rowsPerStrip?: number;
  tile?: { width: number; height: number };
  planar?: number;
  predictor?: number;
  colorMap?: number[];
  extraSamples?: number[];
  sampleFormat?: number[];
  subfileType?: number;
  inkSet?: number;
  /** Extra tags written as given, for hostile cases: [tag, type, values]. */
  extra?: [number, 3 | 4, number[]][];
};

type Entry = { tag: number; type: 3 | 4; values: number[] };

export function buildTiff(pages: FixturePage[], littleEndian = true): Uint8Array<ArrayBuffer> {
  const parts: Uint8Array[] = [];
  let size = 0;
  const put = (bytes: Uint8Array): number => {
    const at = size;
    parts.push(bytes);
    size += bytes.length;
    if (size % 2) {
      parts.push(new Uint8Array(1));
      size += 1;
    }
    return at;
  };
  const header = new Uint8Array(8);
  put(header);
  const ifds: { at: number; bytes: Uint8Array }[] = [];
  for (const page of pages) {
    const offsets = page.strips.map(put);
    const counts = page.strips.map((strip) => strip.length);
    const entries: Entry[] = [
      { tag: 256, type: 4, values: [page.width] },
      { tag: 257, type: 4, values: [page.height] },
      { tag: 258, type: 3, values: page.bitsPerSample },
      { tag: 259, type: 3, values: [page.compression ?? 1] },
      { tag: 262, type: 3, values: [page.photometric] },
      { tag: 277, type: 3, values: [page.bitsPerSample.length] },
    ];
    if (page.subfileType !== undefined)
      entries.push({ tag: 254, type: 4, values: [page.subfileType] });
    if (page.planar !== undefined) entries.push({ tag: 284, type: 3, values: [page.planar] });
    if (page.predictor !== undefined) entries.push({ tag: 317, type: 3, values: [page.predictor] });
    if (page.colorMap) entries.push({ tag: 320, type: 3, values: page.colorMap });
    if (page.inkSet !== undefined) entries.push({ tag: 332, type: 3, values: [page.inkSet] });
    if (page.extraSamples) entries.push({ tag: 338, type: 3, values: page.extraSamples });
    if (page.sampleFormat) entries.push({ tag: 339, type: 3, values: page.sampleFormat });
    if (page.tile) {
      entries.push(
        { tag: 322, type: 4, values: [page.tile.width] },
        { tag: 323, type: 4, values: [page.tile.height] },
        { tag: 324, type: 4, values: offsets },
        { tag: 325, type: 4, values: counts },
      );
    } else {
      entries.push(
        { tag: 273, type: 4, values: offsets },
        { tag: 278, type: 4, values: [page.rowsPerStrip ?? page.height] },
        { tag: 279, type: 4, values: counts },
      );
    }
    for (const [tag, type, values] of page.extra ?? []) {
      const index = entries.findIndex((entry) => entry.tag === tag);
      if (index >= 0) entries.splice(index, 1);
      entries.push({ tag, type, values });
    }
    entries.sort((a, b) => a.tag - b.tag);
    const encoded = entries.map((entry) => {
      const width = entry.type === 3 ? 2 : 4;
      const bytes = new Uint8Array(Math.max(4, entry.values.length * width));
      const view = new DataView(bytes.buffer);
      entry.values.forEach((value, i) => {
        if (entry.type === 3) view.setUint16(i * 2, value, littleEndian);
        else view.setUint32(i * 4, value, littleEndian);
      });
      const outside = entry.values.length * width > 4;
      return { entry, bytes, at: outside ? put(bytes) : -1 };
    });
    const ifd = new Uint8Array(2 + entries.length * 12 + 4);
    const view = new DataView(ifd.buffer);
    view.setUint16(0, entries.length, littleEndian);
    encoded.forEach(({ entry, bytes, at }, i) => {
      const o = 2 + i * 12;
      view.setUint16(o, entry.tag, littleEndian);
      view.setUint16(o + 2, entry.type, littleEndian);
      view.setUint32(o + 4, entry.values.length, littleEndian);
      if (at >= 0) view.setUint32(o + 8, at, littleEndian);
      else ifd.set(bytes.subarray(0, 4), o + 8);
    });
    ifds.push({ at: put(ifd), bytes: ifd });
  }
  ifds.forEach((ifd, i) => {
    const next = ifds[i + 1]?.at ?? 0;
    new DataView(ifd.bytes.buffer).setUint32(ifd.bytes.length - 4, next, littleEndian);
  });
  const headerView = new DataView(header.buffer);
  header[0] = header[1] = littleEndian ? 0x49 : 0x4d;
  headerView.setUint16(2, 42, littleEndian);
  headerView.setUint32(4, ifds[0]?.at ?? 0, littleEndian);
  const out = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** TIFF LZW with literal codes only (9 bits each, most significant bit first): fine below 250 bytes. */
export function lzwLiterals(bytes: Uint8Array): Uint8Array {
  const codes = [256, ...bytes, 257];
  const out = new Uint8Array(Math.ceil((codes.length * 9) / 8));
  let bit = 0;
  for (const code of codes) {
    for (let b = 8; b >= 0; b -= 1) {
      if ((code >> b) & 1) out[bit >> 3] = (out[bit >> 3] ?? 0) | (0x80 >> (bit & 7));
      bit += 1;
    }
  }
  return out;
}

/** The offset of the first IFD, read from the header. */
export function firstIfdOffset(tiff: Uint8Array): number {
  const littleEndian = tiff[0] === 0x49;
  return new DataView(tiff.buffer, tiff.byteOffset).getUint32(4, littleEndian);
}
