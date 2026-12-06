/**
 * Undoes the predictors a FlateDecode or LZWDecode stream may carry
 * (/DecodeParms /Predictor): TIFF predictor 2 and the PNG predictors 10 to 15,
 * where every row starts with its own filter byte. Pure; no PDF objects.
 */

export type PredictorParams = {
  predictor: number;
  colors: number;
  bitsPerComponent: number;
  columns: number;
};

/** Bytes in one row of samples, without the PNG filter byte. */
export function rowBytes(params: PredictorParams): number {
  return Math.ceil((params.colors * params.bitsPerComponent * params.columns) / 8);
}

/** Bytes the encoded data must hold for `rows` rows. */
export function encodedLength(params: PredictorParams, rows: number): number {
  return (rowBytes(params) + (params.predictor >= 10 ? 1 : 0)) * rows;
}

function paeth(left: number, up: number, upLeft: number): number {
  const estimate = left + up - upLeft;
  const toLeft = Math.abs(estimate - left);
  const toUp = Math.abs(estimate - up);
  const toUpLeft = Math.abs(estimate - upLeft);
  if (toLeft <= toUp && toLeft <= toUpLeft) return left;
  return toUp <= toUpLeft ? up : upLeft;
}

/**
 * The samples behind predicted data, `rows` rows of `rowBytes(params)` bytes.
 * Returns null when the data is too short, a row names a filter that does not
 * exist, or the predictor is one this module does not undo (TIFF 2 is only
 * undone for 8-bit samples).
 */
export function undoPredictor(
  data: Uint8Array,
  params: PredictorParams,
  rows: number,
): Uint8Array | null {
  const { predictor } = params;
  const width = rowBytes(params);
  if (
    !Number.isInteger(rows) ||
    !Number.isInteger(width) ||
    rows < 0 ||
    width < 0 ||
    !Number.isSafeInteger(width * rows)
  ) {
    return null;
  }
  if (predictor === 1) {
    return data.length >= width * rows ? data.subarray(0, width * rows) : null;
  }
  if (predictor === 2) {
    if (params.bitsPerComponent !== 8 || data.length < width * rows) return null;
    const bpp = Math.max(1, Math.ceil((params.colors * params.bitsPerComponent) / 8));
    const out = new Uint8Array(width * rows);
    for (let row = 0; row < rows; row += 1) {
      const start = row * width;
      for (let i = 0; i < width; i += 1) {
        const left = i >= bpp ? (out[start + i - bpp] ?? 0) : 0;
        out[start + i] = ((data[start + i] ?? 0) + left) & 0xff;
      }
    }
    return out;
  }

  if (predictor < 10 || predictor > 15) return null;
  if (data.length < (width + 1) * rows) return null;
  const bpp = Math.max(1, Math.ceil((params.colors * params.bitsPerComponent) / 8));
  const out = new Uint8Array(width * rows);
  for (let row = 0; row < rows; row += 1) {
    const source = row * (width + 1);
    const filter = data[source];
    const start = row * width;
    const previous = start - width;
    for (let i = 0; i < width; i += 1) {
      const raw = data[source + 1 + i] ?? 0;
      const left = i >= bpp ? (out[start + i - bpp] ?? 0) : 0;
      const up = row > 0 ? (out[previous + i] ?? 0) : 0;
      const upLeft = row > 0 && i >= bpp ? (out[previous + i - bpp] ?? 0) : 0;
      let value: number;
      switch (filter) {
        case 0:
          value = raw;
          break;
        case 1:
          value = raw + left;
          break;
        case 2:
          value = raw + up;
          break;
        case 3:
          value = raw + ((left + up) >> 1);
          break;
        case 4:
          value = raw + paeth(left, up, upLeft);
          break;
        default:
          return null;
      }
      out[start + i] = value & 0xff;
    }
  }
  return out;
}
