import { create } from 'qrcode';
import { ToolError } from '@/lib/errors';
import { s } from './strings';

export type QrMatrix = { size: number; dark: (x: number, y: number) => boolean };

/** The modules of a QR code for the text, with medium error correction. */
export function qrMatrix(text: string): QrMatrix {
  let qr: ReturnType<typeof create>;
  try {
    qr = create(text, { errorCorrectionLevel: 'M' });
  } catch {
    throw new ToolError(s.qrTooLong);
  }
  const { size, data } = qr.modules;
  return { size, dark: (x, y) => Boolean(data[y * size + x]) };
}
