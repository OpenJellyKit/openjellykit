import { s } from '@/strings/errors';

/**
 * An error whose message is written for the person using the tool.
 *
 * Throw this from `logic.ts` for expected failures ("That is not valid JSON",
 * "This PDF is password protected"). Shells show the message as-is. Any other
 * error is treated as a bug and shown with a generic lead-in.
 */
export class ToolError extends Error {
  /** Optional extra line, e.g. where in the input the problem is. */
  readonly detail?: string;
  /**
   * The same run may well work if tried again unchanged (an engine that could not be downloaded
   * while offline). Where the shell can rerun, the message carries a "Try again" button.
   */
  readonly retry?: boolean;

  constructor(
    message: string,
    options: { detail?: string; cause?: unknown; retry?: boolean } = {},
  ) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'ToolError';
    this.detail = options.detail;
    if (options.retry) this.retry = true;
  }
}

/** Whether an error says that trying the same run again may work. */
export function canRetry(error: unknown): boolean {
  return isToolError(error) && error.retry === true;
}

export function isToolError(error: unknown): error is ToolError {
  return error instanceof Error && error.name === 'ToolError';
}

/** True for the errors produced by AbortController and by `throwIfAborted`. */
export function isAbortError(error: unknown): boolean {
  return error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError');
}

export function abortError(message = s.cancelled): Error {
  return new DOMException(message, 'AbortError');
}

/** Throws an AbortError if the signal has fired. Call between chunks of work. */
export function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw abortError();
}

export type ErrorDescription = { message: string; detail?: string; expected: boolean };

/** Turns anything thrown into text that is safe and useful to show. */
export function describeError(error: unknown): ErrorDescription {
  if (isToolError(error)) return { message: error.message, detail: error.detail, expected: true };
  if (error instanceof Error) {
    return {
      message: s.unexpected,
      detail: error.message || error.name,
      expected: false,
    };
  }
  return {
    message: s.unexpected,
    detail: typeof error === 'string' ? error : undefined,
    expected: false,
  };
}
