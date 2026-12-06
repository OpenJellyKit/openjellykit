// gifenc ships no types. Only what this engine calls is declared.
declare module 'gifenc' {
  export type GifPalette = number[][];
  export type GifFrameOptions = {
    palette?: GifPalette | null;
    delay?: number;
    repeat?: number;
    transparent?: boolean;
    transparentIndex?: number;
    colorDepth?: number;
    dispose?: number;
  };
  export type GifEncoderInstance = {
    writeFrame: (
      index: Uint8Array,
      width: number,
      height: number,
      options?: GifFrameOptions,
    ) => void;
    finish: () => void;
    bytes: () => Uint8Array;
    /** The bytes written so far, as a view onto the encoder's buffer (writable). */
    bytesView: () => Uint8Array;
  };
  export function GIFEncoder(options?: {
    initialCapacity?: number;
    auto?: boolean;
  }): GifEncoderInstance;
  export function quantize(
    rgba: Uint8Array | Uint8ClampedArray,
    maxColors: number,
    options?: { format?: 'rgb565' | 'rgb444' | 'rgba4444' },
  ): GifPalette;
}
