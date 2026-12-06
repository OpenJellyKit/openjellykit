/**
 * Input limits: how much a tool will take, and the check that turns the rest
 * away with a message before anything is read into memory.
 *
 * A tool declares `limits` in meta.ts. The shells apply them (and these
 * defaults for whatever is not declared) to every way input can arrive: typed,
 * pasted, dropped, picked or handed over. Custom layouts get the same checks
 * from `useInputLimits()` in `@/ui`.
 *
 * Framework-free and small: it is part of every tool page.
 */
import { limitStrings as s } from '@/strings/limits';
import { ToolError } from './errors';
import type { ToolAccepts, ToolLimits } from './tool';

const MIB = 1024 * 1024;

/** A text area cannot usefully hold more than this, whatever a tool declares. */
export const MAX_TEXT_BYTES = 32 * MIB;

/** What applies when a tool's `limits` leaves a field out. */
export const DEFAULT_LIMITS = {
  /** No browser reads a larger file into memory in one piece. */
  maxInputBytes: 2048 * MIB,
  /** Past this, typing in a text area lags on an ordinary laptop. */
  maxTextBytes: 5 * MIB,
  maxFiles: 500,
} as const;

export type ResolvedLimits = {
  maxInputBytes: number;
  maxTextBytes: number;
  maxFiles: number;
  /** Null when the tool sets no combined limit. */
  maxTotalBytes: number | null;
  /** Null when the tool gives no warning threshold. */
  warnBytes: number | null;
};

/** A tool's declared limits with the defaults filled in. */
export function resolveLimits(
  limits?: ToolLimits | null,
  accepts?: Pick<ToolAccepts, 'maxFiles'> | null,
): ResolvedLimits {
  return {
    maxInputBytes: limits?.maxInputBytes ?? DEFAULT_LIMITS.maxInputBytes,
    maxTextBytes: Math.min(limits?.maxTextBytes ?? DEFAULT_LIMITS.maxTextBytes, MAX_TEXT_BYTES),
    maxFiles: limits?.maxFiles ?? accepts?.maxFiles ?? DEFAULT_LIMITS.maxFiles,
    maxTotalBytes: limits?.maxTotalBytes ?? null,
    warnBytes: limits?.warnBytes ?? null,
  };
}

/** UTF-8 size of a string without building the bytes. */
function utf8Bytes(text: string): number {
  let bytes = 0;
  for (let index = 0; index < text.length; index += 1) {
    const unit = text.charCodeAt(index);
    if (unit < 0x80) bytes += 1;
    else if (unit < 0x800) bytes += 2;
    else if (unit >= 0xd800 && unit <= 0xdbff) {
      // A surrogate pair is four bytes in all; count it here and skip its second half.
      bytes += 4;
      index += 1;
    } else bytes += 3;
  }
  return bytes;
}

/**
 * The error to show when text is over the limit, or null when it fits.
 * Cheap for ordinary input: the text is only measured when its length alone
 * cannot settle the question.
 */
export function textLimitError(
  text: string,
  limits: Pick<ResolvedLimits, 'maxTextBytes'>,
): ToolError | null {
  const max = limits.maxTextBytes;
  // Every UTF-16 unit is between one and three UTF-8 bytes.
  if (text.length * 3 <= max) return null;
  // Over on length alone: report that length rather than walk a huge string.
  const size = text.length > max ? text.length : utf8Bytes(text);
  if (size <= max) return null;
  return new ToolError(s.textTooLarge(size, max), { detail: s.textTooLargeDetail });
}

/** The same check for text that is still a file: nothing is read. */
export function textFileLimitError(
  file: { name: string; size: number },
  limits: Pick<ResolvedLimits, 'maxTextBytes'>,
): ToolError | null {
  return file.size > limits.maxTextBytes
    ? new ToolError(s.fileTooLarge(file.name, file.size, limits.maxTextBytes))
    : null;
}

/** The check for one file a tool is about to open. Reads nothing. */
export function fileLimitError(
  file: { name: string; size: number },
  limits: Pick<ResolvedLimits, 'maxInputBytes'>,
): ToolError | null {
  return file.size > limits.maxInputBytes
    ? new ToolError(s.fileTooLarge(file.name, file.size, limits.maxInputBytes))
    : null;
}

export type FileIntake<T> = {
  /** The files to take, in the order given. */
  accepted: T[];
  /** One sentence for each file, or group of files, that was turned away. */
  refused: string[];
  /** One sentence for each accepted file that is large enough to be slow. */
  warnings: string[];
  /** How many files were turned away. */
  refusedCount: number;
};

/**
 * The warning for a file at or over the tool's `warnBytes`, or null. The file
 * is still taken: this says it may be slow, it does not refuse it.
 */
export function fileWarning(
  file: { name: string; size: number },
  limits: Pick<ResolvedLimits, 'warnBytes'>,
): string | null {
  return limits.warnBytes !== null && file.size >= limits.warnBytes
    ? s.largeFileWarning(file.name, file.size)
    : null;
}

/**
 * Decides which of the incoming files a tool takes. `held` is what the tool
 * already has (its queue), so the count and combined-size limits apply to the
 * whole set. Reads sizes only, never contents.
 */
export function admitFiles<T extends { name: string; size: number }>(
  incoming: readonly T[],
  limits: ResolvedLimits,
  held: { count: number; bytes: number } = { count: 0, bytes: 0 },
): FileIntake<T> {
  const accepted: T[] = [];
  const refused: string[] = [];
  const warnings: string[] = [];
  let count = held.count;
  let bytes = held.bytes;
  let overCount = 0;

  for (const file of incoming) {
    if (file.size > limits.maxInputBytes) {
      refused.push(s.fileTooLarge(file.name, file.size, limits.maxInputBytes));
      continue;
    }
    if (count >= limits.maxFiles) {
      overCount += 1;
      continue;
    }
    if (limits.maxTotalBytes !== null && bytes + file.size > limits.maxTotalBytes) {
      refused.push(s.totalTooLarge(file.name, limits.maxTotalBytes));
      continue;
    }
    const warning = fileWarning(file, limits);
    if (warning) warnings.push(warning);
    accepted.push(file);
    count += 1;
    bytes += file.size;
  }
  if (overCount > 0) refused.push(s.tooManyFiles(limits.maxFiles, overCount));
  return { accepted, refused, warnings, refusedCount: incoming.length - accepted.length };
}
