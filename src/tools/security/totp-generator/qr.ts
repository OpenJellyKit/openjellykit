import { encodeQr } from '@/engines/qr-matrix';
import { ToolError } from '@/lib/errors';
import { s } from './strings';

export type QrMatrix = { size: number; dark: (x: number, y: number) => boolean };

/** The modules of a QR code for the text, with medium error correction. */
export function qrMatrix(text: string): QrMatrix {
  try {
    const matrix = encodeQr(text, 'M');
    return { size: matrix.size, dark: (x, y) => matrix.isDark(y, x) };
  } catch {
    throw new ToolError(s.qrTooLong);
  }
}
