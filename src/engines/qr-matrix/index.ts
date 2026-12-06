/**
 * QR-matrix engine: turns a payload into a QR module grid and lays it out for
 * drawing, as a canvas fill list or as a compact SVG.
 *
 * Used by tools that encode a structured payload (a Wi-Fi network, a contact
 * card). The payload itself is the tool's business; this engine only encodes
 * it. Encoding is synchronous and cheap (the `qrcode` package is small), so it
 * may run during render.
 */
import { create } from 'qrcode';
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import { s } from './strings';

export type ErrorCorrection = 'L' | 'M' | 'Q' | 'H';

export type QrMatrix = {
  /** Modules per side, without the quiet margin. */
  size: number;
  /** QR version, 1 to 40. */
  version: number;
  isDark: (row: number, column: number) => boolean;
};

/** The most characters any QR code holds (digits only, version 40, level L). */
export const MAX_QR_CHARACTERS = 7089;

/** Encodes text (as UTF-8 where needed). Throws a ToolError when it is empty or does not fit. */
export function encodeQr(text: string, errorCorrection: ErrorCorrection): QrMatrix {
  if (!text) throw new ToolError(s.empty);
  // Checked first because the encoder spends seconds on megabytes before giving up.
  if (text.length > MAX_QR_CHARACTERS) {
    throw new ToolError(s.tooMuch, { detail: s.tooMuchDetail(formatNumber(MAX_QR_CHARACTERS)) });
  }
  try {
    const code = create(text, { errorCorrectionLevel: errorCorrection });
    const { size, data } = code.modules;
    return {
      size,
      version: code.version,
      isDark: (row, column) => data[row * size + column] === 1,
    };
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : '';
    if (/too big/i.test(message)) {
      throw new ToolError(s.tooMuch, {
        detail: errorCorrection === 'L' ? s.shorten : s.shortenOrLower,
        cause,
      });
    }
    throw new ToolError(s.failed, { detail: message || undefined, cause });
  }
}

export type QrLayout = {
  /** Pixels per module: whole, so module edges land on pixel edges. */
  cell: number;
  /** Side of the square image in pixels, margin included. */
  pixels: number;
  /** Modules per side, margin included. */
  total: number;
  /** Margin in pixels on each side. */
  offset: number;
};

/** Fits `modules` plus a quiet margin into at most `requestedPixels` (never under 1 px a module). */
export function layoutQr(modules: number, margin: number, requestedPixels: number): QrLayout {
  const quiet = Math.max(0, Math.round(margin));
  const total = modules + quiet * 2;
  const cell = Math.max(1, Math.floor(requestedPixels / total));
  return { cell, pixels: cell * total, total, offset: quiet * cell };
}

export type Run = { row: number; column: number; length: number };

/** Every horizontal run of dark modules, left to right, top to bottom. */
export function darkRuns(matrix: QrMatrix): Run[] {
  const runs: Run[] = [];
  for (let row = 0; row < matrix.size; row += 1) {
    let column = 0;
    while (column < matrix.size) {
      if (!matrix.isDark(row, column)) {
        column += 1;
        continue;
      }
      let end = column;
      while (end + 1 < matrix.size && matrix.isDark(row, end + 1)) end += 1;
      runs.push({ row, column, length: end - column + 1 });
      column = end + 1;
    }
  }
  return runs;
}

/** The part of a 2D context the drawing needs, so this stays free of the DOM. */
export type FillTarget = {
  fillStyle: unknown;
  fillRect: (x: number, y: number, width: number, height: number) => void;
};

/** Draws the dark modules at (x, y), `cell` pixels each. The background is the caller's. */
export function drawQr(
  target: FillTarget,
  matrix: QrMatrix,
  at: { x: number; y: number; cell: number; color: string },
): void {
  target.fillStyle = at.color;
  for (const run of darkRuns(matrix)) {
    target.fillRect(
      at.x + run.column * at.cell,
      at.y + run.row * at.cell,
      run.length * at.cell,
      at.cell,
    );
  }
}

function hexColor(value: string, fallback: string): string {
  return /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : fallback;
}

/** A compact SVG: one background rectangle and one path holding every dark module. */
export function qrToSvg(
  matrix: QrMatrix,
  options: { margin: number; dark?: string; light?: string; pixels?: number },
): string {
  const quiet = Math.max(0, Math.round(options.margin));
  const total = matrix.size + quiet * 2;
  const path = darkRuns(matrix)
    .map((run) => `M${run.column + quiet} ${run.row + quiet}h${run.length}v1h-${run.length}z`)
    .join('');
  const side = options.pixels ?? total * 8;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges">` +
    `<rect width="${total}" height="${total}" fill="${hexColor(options.light ?? '', '#ffffff')}"/>` +
    `<path fill="${hexColor(options.dark ?? '', '#000000')}" d="${path}"/>` +
    `</svg>`
  );
}

/** Renders the matrix as RGBA pixels (black on white), `cell` pixels a module, with a margin. */
export function matrixToPixels(
  matrix: QrMatrix,
  cell = 4,
  margin = 4,
): { data: Uint8ClampedArray; width: number; height: number } {
  const side = (matrix.size + margin * 2) * cell;
  const data = new Uint8ClampedArray(side * side * 4).fill(255);
  for (const run of darkRuns(matrix)) {
    for (let y = 0; y < cell; y += 1) {
      const top = (run.row + margin) * cell + y;
      const left = (run.column + margin) * cell;
      for (let x = 0; x < run.length * cell; x += 1) {
        const index = (top * side + left + x) * 4;
        data[index] = 0;
        data[index + 1] = 0;
        data[index + 2] = 0;
      }
    }
  }
  return { data, width: side, height: side };
}

/**
 * Finds and reads one QR code in RGBA pixels, light-on-dark codes included.
 * Returns null when there is none it can read. Loads the decoder on first use;
 * run it in a worker for photos, as it walks every pixel.
 */
export async function decodeQrPixels(
  data: Uint8ClampedArray,
  width: number,
  height: number,
): Promise<string | null> {
  if (width < 1 || height < 1 || data.length < width * height * 4) return null;
  const { default: jsQR } = await import('jsqr');
  const found = jsQR(data, width, height, { inversionAttempts: 'attemptBoth' });
  return found ? found.data : null;
}
