declare module 'qrcode/lib/core/qrcode' {
  export interface QrCoreCode {
    modules: {
      size: number;
      data: Uint8Array;
    };
    version: number;
  }

  export function create(
    data: string,
    options?: {
      errorCorrectionLevel?: 'L' | 'M' | 'Q' | 'H' | 'low' | 'medium' | 'quartile' | 'high';
    },
  ): QrCoreCode;
}
