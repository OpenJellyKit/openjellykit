/**
 * State in the URL hash, e.g. `#amount=250000&rate=6.5`.
 *
 * The hash is never sent to a server, so shareable links keep the site's
 * promise that inputs stay on the device.
 */

function currentHash(): string {
  return globalThis.location?.hash ?? '';
}

export function readHashParams(hash: string = currentHash()): URLSearchParams {
  return new URLSearchParams(hash.replace(/^#/, ''));
}

/**
 * Whether a fragment holds state rather than pointing at an element. State is
 * always written as `key=value` pairs, so a fragment without "=" (`#main`
 * from the skip link, `#faq`) is an in-page anchor. An empty fragment is
 * state: every value at its starting point.
 */
export function isStateHash(hash: string = currentHash()): boolean {
  const text = hash.replace(/^#/, '');
  return text === '' || text.includes('=');
}

/**
 * Replaces the hash without adding a history entry or scrolling. With nothing
 * to write, an in-page anchor in the address is left where it is.
 */
export function writeHashParams(params: URLSearchParams): void {
  if (typeof window === 'undefined') return;
  const text = params.toString();
  if (!text && !isStateHash(window.location.hash)) return;
  const { pathname, search } = window.location;
  const next = `${pathname}${search}${text ? `#${text}` : ''}`;
  if (next !== `${pathname}${search}${window.location.hash}`) {
    window.history.replaceState(window.history.state, '', next);
  }
}

/** The current page address including hash state, for a "Copy link" button. */
export function currentShareUrl(): string {
  return typeof window === 'undefined' ? '' : window.location.href;
}
