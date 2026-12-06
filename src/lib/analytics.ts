/**
 * What page-view counting is allowed to see.
 *
 * The analytics script would, left alone, report the full address of the page:
 * path, query string and fragment. Calculators and visual tools keep the
 * values a person typed in the fragment, so that part must never leave the
 * device. `redactEvent` is the one gate every event passes through before it
 * is sent, and it is deliberately free of framework code so it can be tested
 * on its own.
 *
 * The script also reports where a visitor came from, and it reads that from
 * the document itself rather than from the event, so the gate never sees it.
 * `narrowReferrer` covers that side: it cuts the referrer down to the site it
 * names before the script is on the page, and `referrerIsBare` lets the gate
 * refuse to send anything if that ever turns out not to hold.
 */

/** The shape the analytics script hands to its `beforeSend` hook. */
export type OutgoingEvent = { type: string; url: string };

/** `https://host/path` with everything from the first `?` or `#` removed. */
export function stripAddress(address: string): string {
  try {
    const url = new URL(address);
    // origin + pathname also drops any user:password@ part.
    return `${url.origin}${url.pathname}`;
  } catch {
    // Not an absolute URL: cut it by hand rather than let anything through.
    const cut = address.search(/[?#]/);
    return cut === -1 ? address : address.slice(0, cut);
  }
}

/**
 * Lets page views through with a bare address and drops every other kind of
 * event. Returning null tells the script to send nothing.
 */
export function redactEvent<T extends OutgoingEvent>(event: T): T | null {
  if (event.type !== 'pageview') return null;
  return { ...event, url: stripAddress(event.url) };
}

/**
 * The site a referrer names and nothing more: `https://mail.example.org/inbox/7?id=4`
 * becomes `https://mail.example.org/`. Which page someone was on, and whatever
 * its address carried, is not ours to pass on. Anything that cannot be read as
 * an address with a host becomes the empty string, which reports no referrer.
 */
export function stripReferrer(referrer: string): string {
  try {
    const url = new URL(referrer);
    // Built from the scheme and host rather than `origin`, which is "null" for
    // the app schemes some referrers use. Credentials are dropped with the rest.
    return url.host ? `${url.protocol}//${url.host}/` : '';
  } catch {
    return '';
  }
}

/**
 * Replaces what `document.referrer` answers with its `stripReferrer` form, for
 * the lifetime of the document.
 *
 * The analytics script reads the referrer straight from the document each
 * time it sends and never shows it to `beforeSend`, so the value has to be
 * narrowed at its source, before the script can run. A document's referrer
 * never changes, which makes it safe to work out once. Calling this again is
 * harmless.
 *
 * Returns whether the document now answers with a bare site. It never throws:
 * a document that will not take the replacement is reported as `false`, and
 * the caller must then not count at all.
 */
export function narrowReferrer(doc: Pick<Document, 'referrer'>): boolean {
  try {
    const bare = stripReferrer(doc.referrer);
    // An own property takes precedence over the accessor on Document.prototype.
    Object.defineProperty(doc, 'referrer', {
      configurable: true,
      enumerable: true,
      get: () => bare,
    });
  } catch {
    // Decided below, by what the document actually answers.
  }
  return referrerIsBare(doc);
}

/**
 * True when the document's referrer is empty or names a site and nothing
 * else, which is the only state in which a page view may be sent.
 */
export function referrerIsBare(doc: Pick<Document, 'referrer'>): boolean {
  try {
    const referrer = doc.referrer;
    return referrer === stripReferrer(referrer);
  } catch {
    return false;
  }
}

/**
 * The route a path belongs to, with dynamic segments named rather than
 * filled in: `/pdf/merge-pdf/` with `{ slug: 'merge-pdf' }` is `/pdf/[slug]/`.
 * Only the path and the route's own parameters are used, never the query.
 */
export function routePattern(
  pathname: string,
  params: Readonly<Record<string, string | string[] | undefined>> | null,
): string {
  const segments = pathname.split('/');
  for (const [name, value] of Object.entries(params ?? {})) {
    if (typeof value !== 'string' || value === '') continue;
    // Dynamic segments sit at the end of our routes, so match from the right.
    const index = segments.lastIndexOf(value);
    if (index > 0) segments[index] = `[${name}]`;
  }
  return segments.join('/');
}
