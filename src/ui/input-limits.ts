'use client';

import { useMemo } from 'react';
import type { ToolError } from '@/lib/errors';
import {
  admitFiles,
  fileLimitError,
  fileWarning,
  resolveLimits,
  textFileLimitError,
  textLimitError,
  type FileIntake,
  type ResolvedLimits,
} from '@/lib/limits';
import { useToolRuntime } from './tool-runtime';

export type InputLimits = {
  limits: ResolvedLimits;
  /** The error to show for text that is too large, or null when it fits. */
  checkText: (text: string) => ToolError | null;
  /** The same for a file about to be read into a text input. Reads nothing. */
  checkTextFile: (file: { name: string; size: number }) => ToolError | null;
  /** The error to show for one file that is too large to open, or null. Reads nothing. */
  checkFile: (file: { name: string; size: number }) => ToolError | null;
  /** The warning for a file at or over `warnBytes`, which is still taken, or null. */
  warnFile: (file: { name: string; size: number }) => string | null;
  /**
   * Splits incoming files into those to take and reasons for the rest. `held`
   * is what the tool already has, so count and combined size cover the lot.
   */
  admit: <T extends { name: string; size: number }>(
    incoming: readonly T[],
    held?: { count: number; bytes: number },
  ) => FileIntake<T>;
};

/**
 * The limits declared in the tool's meta.ts (with defaults filled in) and the
 * checks that apply them. Every path by which input can arrive goes through
 * one of these before anything is read: that is what keeps a 3 GB file or a
 * 200 MB paste from freezing the page.
 *
 * Kept apart from the runtime context so that code which only needs the
 * context (every set of option fields does) does not carry the checks and
 * their messages.
 */
export function useInputLimits(): InputLimits {
  const runtime = useToolRuntime();
  return useMemo(() => {
    const limits = resolveLimits(runtime?.limits, runtime?.files);
    return {
      limits,
      checkText: (text) => textLimitError(text, limits),
      checkTextFile: (file) => textFileLimitError(file, limits),
      checkFile: (file) => fileLimitError(file, limits),
      warnFile: (file) => fileWarning(file, limits),
      admit: (incoming, held) => admitFiles(incoming, limits, held),
    };
  }, [runtime]);
}
