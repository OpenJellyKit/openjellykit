import { ToolError } from '@/lib/errors';
import { s } from './strings';

/**
 * The most decoded audio the engine will hold, in bytes of 32-bit samples.
 * Processing keeps the input, the result and the encoded WAV in memory at
 * once, so the peak is about three times this: enough to stay within what a
 * phone browser will give one tab.
 */
export const MAX_DECODED_BYTES = 512 * 1024 * 1024;

/** About how many minutes of 48 kHz stereo audio the budget holds. */
export const BUDGET_MINUTES = Math.floor(MAX_DECODED_BYTES / (4 * 2 * 48_000) / 60);

/** Throws when this many samples (frames × channels) would exceed the budget. */
export function checkBudget(samples: number): void {
  if (samples * 4 > MAX_DECODED_BYTES) {
    throw new ToolError(s.tooLong(String(BUDGET_MINUTES)), { detail: s.tooLongDetail });
  }
}

/**
 * Checks a duration before decoding, assuming stereo at the rate it will be
 * decoded at, so that a file far too long is refused before the browser
 * spends memory on it.
 */
export function checkDuration(seconds: number, sampleRate: number, channels = 2): void {
  if (Number.isFinite(seconds) && seconds > 0)
    checkBudget(Math.ceil(seconds * sampleRate) * channels);
}
