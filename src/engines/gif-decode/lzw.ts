/**
 * GIF's variable-length LZW decoder. Codes are read least significant bit first, start one bit
 * wider than the minimum code size and grow to at most 12 bits. Damaged data never loops or
 * allocates beyond `pixelCount`: decoding stops at the first impossible code.
 */

const MAX_CODES = 4096;

export type LzwResult = {
  /** Palette indices, `pixelCount` long. Pixels past `written` were not in the data. */
  indices: Uint8Array;
  written: number;
};

export function lzwDecode(data: Uint8Array, minCodeSize: number, pixelCount: number): LzwResult {
  const indices = new Uint8Array(pixelCount);
  const clear = 1 << minCodeSize;
  const end = clear + 1;
  const prefix = new Uint16Array(MAX_CODES);
  const suffix = new Uint8Array(MAX_CODES);
  const firstOf = new Uint8Array(MAX_CODES);
  const stack = new Uint8Array(MAX_CODES + 1);
  for (let code = 0; code < clear; code += 1) {
    suffix[code] = code;
    firstOf[code] = code;
  }

  let codeSize = minCodeSize + 1;
  let mask = (1 << codeSize) - 1;
  let next = end + 1;
  let old = -1;
  let written = 0;
  let datum = 0;
  let bits = 0;
  let at = 0;

  while (written < pixelCount) {
    while (bits < codeSize && at < data.length) {
      datum |= (data[at] ?? 0) << bits;
      bits += 8;
      at += 1;
    }
    if (bits < codeSize) break;
    let code = datum & mask;
    datum >>>= codeSize;
    bits -= codeSize;

    if (code === clear) {
      codeSize = minCodeSize + 1;
      mask = (1 << codeSize) - 1;
      next = end + 1;
      old = -1;
      continue;
    }
    if (code === end) break;

    if (old === -1) {
      // The first code after a clear must be a plain colour.
      if (code >= clear) break;
      indices[written] = code;
      written += 1;
      old = code;
      continue;
    }
    if (code > next || (code === next && next >= MAX_CODES)) break;

    const incoming = code;
    let top = 0;
    if (code === next) {
      // The one code the decoder has not built yet: the previous string plus its own first byte.
      stack[top] = firstOf[old] ?? 0;
      top += 1;
      code = old;
    }
    while (code > end) {
      stack[top] = suffix[code] ?? 0;
      top += 1;
      code = prefix[code] ?? 0;
    }
    stack[top] = code;
    top += 1;
    const first = code;

    if (next < MAX_CODES) {
      prefix[next] = old;
      suffix[next] = first;
      firstOf[next] = firstOf[old] ?? 0;
      next += 1;
      if (next > mask && codeSize < 12) {
        codeSize += 1;
        mask = (1 << codeSize) - 1;
      }
    }
    old = incoming;

    while (top > 0 && written < pixelCount) {
      top -= 1;
      indices[written] = stack[top] ?? 0;
      written += 1;
    }
  }
  return { indices, written };
}

/** The row each stored row lands on in an interlaced image (passes 8, 8, 4, 2). */
export function interlacedRows(height: number): Uint32Array {
  const rows = new Uint32Array(height);
  let stored = 0;
  for (const [start, step] of [
    [0, 8],
    [4, 8],
    [2, 4],
    [1, 2],
  ] as const) {
    for (let row = start; row < height; row += step) {
      rows[stored] = row;
      stored += 1;
    }
  }
  return rows;
}
