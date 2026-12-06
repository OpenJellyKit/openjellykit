import { useCallback, useRef, useState, type ComponentType } from 'react';

export type ChromeCode<P> =
  | { status: 'idle' | 'loading' | 'failed'; Component: null }
  | { status: 'ready'; Component: ComponentType<P> };

/**
 * Loads a piece of site chrome (search, palette) on demand, without letting a
 * failed load take the page down.
 *
 * `React.lazy` throws a failed import to the route's error page, which replaces
 * the whole page, and remembers the failure for good. A chunk can fail to load:
 * offline before the service worker is active, or in a tab left open across a
 * deployment that removed the old chunk. Here a failure is a `failed` status
 * the caller renders inline, and calling `request()` again (on the next focus
 * or opening) tries the import again.
 */
export function useChromeCode<P>(
  load: () => Promise<{ default: ComponentType<P> }>,
): ChromeCode<P> & { request(): void } {
  const [code, setCode] = useState<ChromeCode<P>>({ status: 'idle', Component: null });
  // Read by `request` between renders, so a second call while loading is a no-op.
  const status = useRef<ChromeCode<P>['status']>('idle');

  const request = useCallback(() => {
    if (status.current === 'loading' || status.current === 'ready') return;
    status.current = 'loading';
    setCode({ status: 'loading', Component: null });
    load().then(
      (module) => {
        status.current = 'ready';
        setCode({ status: 'ready', Component: module.default });
      },
      () => {
        status.current = 'failed';
        setCode({ status: 'failed', Component: null });
      },
    );
  }, [load]);

  return { ...code, request };
}
