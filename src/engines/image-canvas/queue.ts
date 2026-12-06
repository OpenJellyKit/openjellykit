/**
 * Wraps an async function so calls run one after another, in the order made. Shells describe every
 * dropped file at once; decoding 300 photos side by side can hold gigabytes of pixels and crash a
 * tab, so each decode waits for the one before it. A failed call does not block the next.
 */
export function oneAtATime<A extends unknown[], R>(
  run: (...args: A) => Promise<R>,
): (...args: A) => Promise<R> {
  let last: Promise<unknown> = Promise.resolve();
  return (...args: A) => {
    const next = last.then(
      () => run(...args),
      () => run(...args),
    );
    last = next.catch(() => undefined);
    return next;
  };
}
