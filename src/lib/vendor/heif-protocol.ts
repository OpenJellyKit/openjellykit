/** The messages between heif.ts (the page) and heif.worker.ts. */
import type { DecodeOptions, HeifFailure, HeifImage } from './heif-decode';

export type HeifWorkerRequest = {
  scriptUrl: string;
  wasmUrl: string;
  /** A copy of the file, transferred: the caller's bytes stay with the caller. */
  bytes: Uint8Array;
  options: DecodeOptions;
};

export type HeifWorkerMessage =
  | { type: 'done'; images: HeifImage[] }
  | { type: 'failed'; kind: HeifFailure; reason: string; pixels: number };
