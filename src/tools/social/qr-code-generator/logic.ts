import { create } from 'qrcode';
import { ToolError } from '@/lib/errors';
import { formatNumber } from '@/lib/format';
import { s } from './strings';

export type ErrorCorrection = 'L' | 'M' | 'Q' | 'H';

export type QrMatrix = {
  /** Modules per side. */
  size: number;
  /** QR version, 1 to 40. */
  version: number;
  isDark: (row: number, column: number) => boolean;
};

/**
 * The most characters any QR code can hold: 7,089 digits in the largest code
 * (version 40) at the lowest error correction. Every other kind of character
 * takes more room than a digit, so longer text never fits.
 */
export const MAX_QR_CHARACTERS = 7089;

/** Encodes text as a QR code. Throws a ToolError if it is empty or too long. */
export function buildMatrix(text: string, errorCorrection: ErrorCorrection): QrMatrix {
  if (!text) throw new ToolError(s.enterTheTextOr);
  // The content field is deliberately uncapped, so a whole document can arrive
  // here. The encoder takes seconds to analyse megabytes before it gives up.
  if (text.length > MAX_QR_CHARACTERS) {
    throw new ToolError(s.thatIsTooMuch, {
      detail: s.noQrCodeCanHold(formatNumber(MAX_QR_CHARACTERS)),
    });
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
      throw new ToolError(s.thatIsTooMuch, {
        detail: errorCorrection === 'L' ? s.shortenTheContent : s.shortenTheContentOr,
        cause,
      });
    }
    throw new ToolError(s.theQrCodeCould, {
      detail: message || undefined,
      cause,
    });
  }
}

export type QrLayout = {
  /** Pixels per module: a whole number, so module edges land on pixel edges. */
  cell: number;
  /** Final width and height of the image in pixels. */
  pixels: number;
  /** Modules per side including the quiet margin. */
  total: number;
};

/**
 * Fits the code into roughly `requestedPixels`, using whole-pixel modules.
 * The image is the largest multiple of the module size that fits, and never
 * smaller than one pixel per module.
 */
export function layoutQr(modules: number, margin: number, requestedPixels: number): QrLayout {
  const quiet = Math.max(0, Math.round(margin));
  const total = modules + quiet * 2;
  const cell = Math.max(1, Math.floor(requestedPixels / total));
  return { cell, pixels: cell * total, total };
}

function hexColor(value: string, fallback: string): string {
  return /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : fallback;
}

/** A compact SVG: one background rectangle and one path for all dark modules. */
export function qrToSvg(
  matrix: QrMatrix,
  options: { margin: number; dark: string; light: string; pixels?: number },
): string {
  const quiet = Math.max(0, Math.round(options.margin));
  const total = matrix.size + quiet * 2;
  const segments: string[] = [];
  for (let row = 0; row < matrix.size; row += 1) {
    let column = 0;
    while (column < matrix.size) {
      if (!matrix.isDark(row, column)) {
        column += 1;
        continue;
      }
      // Merge each horizontal run of dark modules into one rectangle.
      let end = column;
      while (end + 1 < matrix.size && matrix.isDark(row, end + 1)) end += 1;
      segments.push(
        `M${column + quiet} ${row + quiet}h${end - column + 1}v1h-${end - column + 1}z`,
      );
      column = end + 1;
    }
  }
  const side = options.pixels ?? total * 8;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${side}" height="${side}" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges">` +
    `<rect width="${total}" height="${total}" fill="${hexColor(options.light, '#ffffff')}"/>` +
    `<path fill="${hexColor(options.dark, '#000000')}" d="${segments.join('')}"/>` +
    `</svg>`
  );
}

/** WCAG contrast ratio between two #rrggbb colors. */
export function contrastRatio(first: string, second: string): number {
  const luminance = (hex: string) => {
    const channels = [1, 3, 5].map(
      (offset) => Number.parseInt(hex.slice(offset, offset + 2), 16) / 255,
    );
    const [r = 0, g = 0, b = 0] = channels.map((value) =>
      value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
    );
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const a = luminance(hexColor(first, '#000000'));
  const b = luminance(hexColor(second, '#ffffff'));
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/** Reasons the code may be hard to scan, in plain words. */
export function scanWarnings(options: { dark: string; light: string; margin: number }): string[] {
  const warnings: string[] = [];
  const ratio = contrastRatio(options.dark, options.light);
  if (ratio < 3) warnings.push(s.theTwoColorsAre);
  else {
    const darkIsDarker =
      contrastRatio(options.dark, '#ffffff') > contrastRatio(options.light, '#ffffff');
    if (!darkIsDarker) warnings.push(s.thePatternIsLighter);
  }
  if (options.margin < 2) warnings.push(s.aMarginOfAt);
  return warnings;
}
