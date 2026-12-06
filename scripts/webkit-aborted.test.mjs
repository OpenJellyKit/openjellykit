import { describe, expect, it } from 'vitest';
import { abortedFetch, abortedPageError } from './lib/webkit-aborted.mjs';

const ORIGIN = 'http://localhost:25681';

/** Mirrors Playwright's splitErrorMessage for WebKit Console.messageAdded errors. */
function splitAsPlaywright(text) {
  const idx = text.indexOf(':');
  return {
    name: idx !== -1 ? text.slice(0, idx) : '',
    message: idx !== -1 && idx + 2 <= text.length ? text.substring(idx + 2) : text,
  };
}

describe('webkit-aborted', () => {
  it('matches same-origin WebKit cancellation console messages', () => {
    expect(
      abortedFetch(
        `Fetch API cannot load ${ORIGIN}/about/?_rsc=1 due to access control checks.`,
        ORIGIN,
      ),
    ).toBe(true);
    expect(abortedFetch(`Cannot load ${ORIGIN}/sw.js due to access control checks.`, ORIGIN)).toBe(
      true,
    );
    expect(
      abortedFetch(`Cannot load script ${ORIGIN}/sw.js due to access control checks.`, ORIGIN),
    ).toBe(true);
    expect(
      abortedFetch(
        `Fetch API cannot load blob:${ORIGIN}/abc-123 due to access control checks.`,
        ORIGIN,
      ),
    ).toBe(true);
    expect(
      abortedFetch(`Cannot load blob:${ORIGIN}/abc-123 due to access control checks.`, ORIGIN),
    ).toBe(true);
    expect(
      abortedFetch(
        `XMLHttpRequest cannot load ${ORIGIN}/search-index.json due to access control checks.`,
        ORIGIN,
      ),
    ).toBe(true);
  });

  it('reconstructs Playwright-split WebKit pageerrors for http and blob URLs', () => {
    const swError = splitAsPlaywright(`Cannot load ${ORIGIN}/sw.js due to access control checks.`);
    expect(swError).toEqual({
      name: 'Cannot load http',
      message: '/localhost:25681/sw.js due to access control checks.',
    });
    expect(abortedPageError(swError, ORIGIN)).toBe(true);

    const fetchError = splitAsPlaywright(
      `Fetch API cannot load ${ORIGIN}/text/?_rsc=1 due to access control checks.`,
    );
    expect(abortedPageError(fetchError, ORIGIN)).toBe(true);

    const blobError = splitAsPlaywright(
      `Fetch API cannot load blob:${ORIGIN}/11111111-2222-3333-4444-555555555555 due to access control checks.`,
    );
    expect(blobError).toEqual({
      name: 'Fetch API cannot load blob',
      message:
        'ttp://localhost:25681/11111111-2222-3333-4444-555555555555 due to access control checks.',
    });
    expect(abortedPageError(blobError, ORIGIN)).toBe(true);

    const blobGeneric = splitAsPlaywright(
      `Cannot load blob:${ORIGIN}/11111111-2222-3333-4444-555555555555 due to access control checks.`,
    );
    expect(abortedPageError(blobGeneric, ORIGIN)).toBe(true);
  });

  it('does not hide cross-origin access-control failures or unrelated errors', () => {
    const crossOriginHttp = `Cannot load https://evil.example/sw.js due to access control checks.`;
    expect(abortedFetch(crossOriginHttp, ORIGIN)).toBe(false);
    expect(abortedPageError(splitAsPlaywright(crossOriginHttp), ORIGIN)).toBe(false);

    const crossOriginBlob = `Fetch API cannot load blob:https://evil.example/abc due to access control checks.`;
    expect(abortedFetch(crossOriginBlob, ORIGIN)).toBe(false);
    expect(abortedPageError(splitAsPlaywright(crossOriginBlob), ORIGIN)).toBe(false);

    const differentPort = `Cannot load http://localhost:9999/sw.js due to access control checks.`;
    expect(abortedFetch(differentPort, ORIGIN)).toBe(false);
    expect(abortedPageError(splitAsPlaywright(differentPort), ORIGIN)).toBe(false);

    const appError = { name: 'TypeError', message: 'Cannot read properties of undefined' };
    expect(abortedPageError(appError, ORIGIN)).toBe(false);

    const opaqueBlob = `Fetch API cannot load blob:null/abc due to access control checks.`;
    expect(abortedFetch(opaqueBlob, ORIGIN)).toBe(false);
  });
});
