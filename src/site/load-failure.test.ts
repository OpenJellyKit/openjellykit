// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { attemptChunkReload, isLoadFailure } from './load-failure';

function named(name: string, message: string): Error {
  const error = new Error(message);
  error.name = name;
  return error;
}

describe('isLoadFailure', () => {
  it('recognises the bundler and browser signatures of code that did not arrive', () => {
    expect(
      isLoadFailure(
        named('ChunkLoadError', 'Failed to load chunk /_next/static/chunks/abc.js from module 1'),
      ),
    ).toBe(true);
    expect(isLoadFailure(new Error('Failed to load chunk /_next/static/chunks/abc.js'))).toBe(true);
    expect(isLoadFailure(new Error('Loading chunk 123 failed.'))).toBe(true);
    expect(isLoadFailure(new Error('Loading CSS chunk 7 failed.'))).toBe(true);
    expect(
      isLoadFailure(
        new TypeError('Failed to fetch dynamically imported module: http://x/_next/a.js'),
      ),
    ).toBe(true);
    expect(
      isLoadFailure(new TypeError('error loading dynamically imported module: http://x/a.js')),
    ).toBe(true);
    expect(isLoadFailure(new TypeError('Importing a module script failed.'))).toBe(true);
  });

  it('does not mistake ordinary tool errors that merely contain the same words', () => {
    for (const error of [
      new TypeError("Cannot read properties of undefined (reading 'payload')"),
      new Error('Invalid download name'),
      new RangeError('Upload size too large'),
      new Error('important field missing'),
      new Error('Could not fetch the colour profile'),
      new Error('import settings are invalid'),
      named('LoadError', 'the workbook could not be read'),
    ]) {
      expect(isLoadFailure(error), error.message).toBe(false);
    }
  });

  it('is false for anything that is not an Error', () => {
    expect(isLoadFailure('Failed to load chunk x')).toBe(false);
    expect(isLoadFailure(null)).toBe(false);
    expect(isLoadFailure({ name: 'ChunkLoadError', message: '' })).toBe(false);
  });
});

describe('attemptChunkReload', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
  });

  afterEach(() => {
    window.sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it('reloads at most once per path within 60 seconds and allows reload after the window', () => {
    const reload = vi.fn();
    expect(attemptChunkReload('/pdf/pdf-to-docx/', 10_000, reload)).toBe(true);
    expect(reload).toHaveBeenCalledTimes(1);

    // Repeat within 60s for the same path does not reload.
    expect(attemptChunkReload('/pdf/pdf-to-docx/', 69_999, reload)).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);

    // Once 60s has elapsed, reload is allowed again.
    expect(attemptChunkReload('/pdf/pdf-to-docx/', 70_000, reload)).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('allows reload on a different path within the 60s window', () => {
    const reload = vi.fn();
    expect(attemptChunkReload('/pdf/pdf-to-docx/', 10_000, reload)).toBe(true);
    expect(attemptChunkReload('/image/image-converter/', 15_000, reload)).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('returns false without reloading when offline', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const reload = vi.fn();
    expect(attemptChunkReload('/pdf/pdf-to-docx/', 10_000, reload)).toBe(false);
    expect(reload).not.toHaveBeenCalled();
  });

  it('never reloads when sessionStorage throws on read or write', () => {
    const reload = vi.fn();
    const getSpy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('Blocked', 'SecurityError');
    });
    expect(attemptChunkReload('/pdf/pdf-to-docx/', 10_000, reload)).toBe(false);
    expect(reload).not.toHaveBeenCalled();
    getSpy.mockRestore();

    const setSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    });
    expect(attemptChunkReload('/pdf/pdf-to-docx/', 10_000, reload)).toBe(false);
    expect(reload).not.toHaveBeenCalled();
    setSpy.mockRestore();
  });
});
