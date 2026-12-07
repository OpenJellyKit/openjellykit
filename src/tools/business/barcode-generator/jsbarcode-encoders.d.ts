declare module 'jsbarcode/bin/barcodes/CODE128/CODE128_AUTO' {
  export interface JsBarcodeEncoderOptions {
    width: number;
    height: number;
    displayValue: boolean;
    textAlign: string;
    textMargin: number;
    fontSize: number;
    flat: boolean;
  }
  export interface JsBarcodeRawEncoding {
    data?: string;
    text?: string;
    options?: { textAlign?: string; fontSize?: number; height?: number };
  }
  export type JsBarcodeEncoded = JsBarcodeRawEncoding | JsBarcodeEncoded[];
  export interface JsBarcodeEncoderInstance {
    valid(): boolean;
    encode(): JsBarcodeEncoded;
  }
  export interface JsBarcodeEncoderConstructor {
    new (data: string, options: JsBarcodeEncoderOptions): JsBarcodeEncoderInstance;
  }
  const CODE128AUTO: JsBarcodeEncoderConstructor;
  export default CODE128AUTO;
}

declare module 'jsbarcode/bin/barcodes/CODE39' {
  import type { JsBarcodeEncoderConstructor } from 'jsbarcode/bin/barcodes/CODE128/CODE128_AUTO';
  export const CODE39: JsBarcodeEncoderConstructor;
}

declare module 'jsbarcode/bin/barcodes/EAN_UPC/EAN13' {
  import type { JsBarcodeEncoderConstructor } from 'jsbarcode/bin/barcodes/CODE128/CODE128_AUTO';
  const EAN13: JsBarcodeEncoderConstructor;
  export default EAN13;
}

declare module 'jsbarcode/bin/barcodes/EAN_UPC/EAN8' {
  import type { JsBarcodeEncoderConstructor } from 'jsbarcode/bin/barcodes/CODE128/CODE128_AUTO';
  const EAN8: JsBarcodeEncoderConstructor;
  export default EAN8;
}

declare module 'jsbarcode/bin/barcodes/EAN_UPC/UPC' {
  import type { JsBarcodeEncoderConstructor } from 'jsbarcode/bin/barcodes/CODE128/CODE128_AUTO';
  const UPC: JsBarcodeEncoderConstructor;
  export default UPC;
}
