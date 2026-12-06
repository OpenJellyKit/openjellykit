/**
 * What a self-hosted engine costs the first time it is used, and what to say when that first use
 * happens with no connection.
 *
 * The sizes are whole megabytes (1 MB = 1,048,576 bytes, as `formatBytes` counts them) — or whole
 * kilobytes (1 KB = 1,024 bytes) for engines under 1 MB — of the files the service worker saves for
 * the engine (see scripts/lib/engines.mjs), the largest alternative build included.
 * engine-size.test.ts computes them from vendor-manifest.json and fails when an engine update moves
 * them, so the copy cannot drift from what is downloaded.
 */
import { ToolError } from '../errors';

export const ENGINE_DOWNLOAD_MB = {
  heif: 1,
  pdfjs: 4,
  tesseract: 7,
} as const;

export const ENGINE_DOWNLOAD_KB = {
  mp3: 130,
} as const;

/** True only when the browser says it has no connection; unknown counts as online. */
export function browserOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

/**
 * The error for an engine that could not be fetched: when the browser is offline, the message the
 * engine gives for that (its size, and that one online run makes it work offline), marked as worth
 * trying again; otherwise `fallback`, the engine's usual failure.
 */
export function engineUnavailable(
  offlineMessage: string,
  fallback: () => ToolError,
  cause: unknown,
): ToolError {
  return browserOffline() ? new ToolError(offlineMessage, { cause, retry: true }) : fallback();
}
