/**
 * Combines an optional parent `AbortSignal` with a millisecond timeout without
 * relying on `AbortSignal.any` (unsupported in Safari 16.4–17.3) and without
 * leaving a dangling timeout timer alive after the operation completes.
 */
export type TimeoutSignal = {
  signal: AbortSignal;
  dispose: () => void;
};

function timeoutError(): Error {
  try {
    return new DOMException('The operation timed out.', 'TimeoutError');
  } catch {
    const error = new Error('The operation timed out.');
    error.name = 'TimeoutError';
    return error;
  }
}

export function withTimeoutSignal(parent: AbortSignal | undefined, ms: number): TimeoutSignal {
  const controller = new AbortController();
  if (parent?.aborted) {
    controller.abort(parent.reason);
    return { signal: controller.signal, dispose: () => undefined };
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  const cleanup = () => {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
    parent?.removeEventListener('abort', onParentAbort);
  };
  const onParentAbort = () => {
    cleanup();
    controller.abort(parent?.reason);
  };

  parent?.addEventListener('abort', onParentAbort, { once: true });
  timer = setTimeout(() => {
    cleanup();
    controller.abort(timeoutError());
  }, ms);

  return { signal: controller.signal, dispose: cleanup };
}
