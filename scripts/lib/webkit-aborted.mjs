/**
 * WebKit's console and pageerror lines for same-origin loads cancelled during
 * navigation (link prefetches, `/sw.js` service-worker registration, or
 * same-origin `blob:` reads). WebKit words these cancellations as access-control
 * failures even though a same-origin load has no cross-origin policy to fail,
 * and Playwright reports `source: "javascript"` console errors as uncaught page
 * errors after splitting them at the first colon (dropping two characters, as
 * if the separator were `": "`).
 *
 * Only exact WebCore prefixes with a URL whose origin equals the test origin
 * are matched; cross-origin failures and real app errors remain reported.
 */

const WEBKIT_ACCESS_CONTROL =
  /^(?:(?:Fetch API|XMLHttpRequest|EventSource|Beacon API) cannot load |Cannot load (?:(?:image|script|stylesheet) )?)(\S+) due to access control checks\.?$/;

/**
 * True when `message` is WebKit's access-control cancellation wording for a
 * URL belonging to `origin` (including same-origin `blob:` URLs).
 */
export function abortedFetch(message, origin) {
  const match = WEBKIT_ACCESS_CONTROL.exec(message);
  if (!match) return false;
  try {
    return new URL(match[1]).origin === origin;
  } catch {
    return false;
  }
}

/**
 * True when a Playwright `pageerror` Error came from WebKit's same-origin load
 * cancellation wording. Playwright's `splitErrorMessage` splits at the first
 * `:` and slices at `index + 2`:
 *   - `"Cannot load http://localhost:25681/sw.js …"` -> name `"Cannot load http"`,
 *     message `"/localhost:25681/sw.js …"` (swallowed `":/"`)
 *   - `"Fetch API cannot load blob:http://localhost:25681/id …"` -> name
 *     `"Fetch API cannot load blob"`, message `"ttp://localhost:25681/id …"`
 *     (swallowed `":h"`)
 */
export function abortedPageError(error, origin) {
  const candidates = [
    error.message,
    `${error.name}:${error.message}`,
    `${error.name}:/${error.message}`,
    `${error.name}:h${error.message}`,
  ];
  return candidates.some((text) => abortedFetch(text, origin));
}
