import { create } from 'qrcode/lib/core/qrcode';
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
