/** Types for webkit-aborted.mjs, used by e2e/support.ts. */

export function abortedFetch(message: string, origin: string): boolean;

export function abortedPageError(error: Pick<Error, 'name' | 'message'>, origin: string): boolean;
