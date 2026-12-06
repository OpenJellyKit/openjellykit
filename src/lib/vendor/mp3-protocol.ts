/**
 * The messages between mp3.ts (the page) and mp3.worker.ts. The page sends
 * the samples a block at a time and waits for each to be encoded before it
 * sends more than one ahead, so the worker never holds more than two blocks.
 */
import type { LameSettings } from './mp3-engine';

export type Mp3WorkerRequest =
  | { type: 'start'; wasmUrl: string; settings: LameSettings }
  | { type: 'block'; samples: Float32Array[] }
  | { type: 'end' };

export type Mp3WorkerMessage =
  | { type: 'ready' }
  /** One block is encoded; `samples` per channel so far. */
  | { type: 'encoded'; samples: number }
  | { type: 'done'; mp3: Uint8Array }
  | { type: 'failed'; kind: 'start' | 'memory' | 'encode'; code: number; reason: string };

/** Samples per channel in each block: 64 frames of MPEG-1, about 1.5 seconds at 48 kHz. */
export const BLOCK_SAMPLES = 1152 * 64;
