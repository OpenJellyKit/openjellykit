import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ToolError, canRetry } from '../errors';
import {
  browserOffline,
  ENGINE_DOWNLOAD_KB,
  ENGINE_DOWNLOAD_MB,
  engineUnavailable,
} from './engine-size';

type Manifest = { files: Record<string, { size: number }> };
const manifest = JSON.parse(
  readFileSync(path.resolve(import.meta.dirname, '../../../vendor-manifest.json'), 'utf8'),
) as Manifest;

/**
 * What the service worker saves on an engine's first use: ENGINE_RULES in
 * scripts/lib/engines.mjs (a script, so restated here; its own tests hold the rules).
 */
const rules: Record<string, { required: string[] | '*'; oneOf: string[][] }> = {
  heif: { required: ['libheif.js', 'libheif.wasm'], oneOf: [] },
  mp3: { required: ['mp3.wasm'], oneOf: [] },
  pdfjs: { required: '*', oneOf: [] },
  tesseract: {
    required: ['worker.min.js', 'lang/eng.traineddata.gz'],
    oneOf: [
      ['core/tesseract-core-lstm.wasm.js'],
      ['core/tesseract-core-simd-lstm.wasm.js'],
      ['core/tesseract-core-relaxedsimd-lstm.wasm.js'],
    ],
  },
};

/** Bytes the service worker saves for an engine on its first use, largest alternative included. */
function firstUseBytes(engine: string): number {
  const rule = rules[engine];
  if (!rule) throw new Error(`no rule for ${engine}`);
  const size = (file: string) => manifest.files[`${engine}/${file}`]?.size ?? 0;
  const required =
    rule.required === '*'
      ? Object.entries(manifest.files)
          .filter(([file]) => file.startsWith(`${engine}/`) && !file.endsWith('.txt'))
          .reduce((sum, [, entry]) => sum + entry.size, 0)
      : rule.required.reduce((sum, file) => sum + size(file), 0);
  const alternatives = rule.oneOf.map((group) => group.reduce((sum, file) => sum + size(file), 0));
  return required + Math.max(0, ...alternatives);
}

describe('ENGINE_DOWNLOAD_MB', () => {
  it.each(Object.entries(ENGINE_DOWNLOAD_MB))(
    '%s says the size that vendor-manifest.json gives (%i MB)',
    (engine, megabytes) => {
      const bytes = firstUseBytes(engine);
      expect(bytes).toBeGreaterThan(1024 * 1024);
      expect(Math.round(bytes / (1024 * 1024))).toBe(megabytes);
    },
  );
});

describe('ENGINE_DOWNLOAD_KB', () => {
  it.each(Object.entries(ENGINE_DOWNLOAD_KB))(
    '%s says the size that vendor-manifest.json gives (%i KB)',
    (engine, kilobytes) => {
      const bytes = firstUseBytes(engine);
      expect(bytes).toBeLessThan(1024 * 1024);
      expect(Math.round(bytes / 1024)).toBe(kilobytes);
    },
  );
});

describe('engineUnavailable', () => {
  afterEach(() => vi.unstubAllGlobals());
  const fallback = () => new ToolError('Could not start.');

  it('blames the connection, and offers another try, only when the browser is offline', () => {
    vi.stubGlobal('navigator', { onLine: false });
    expect(browserOffline()).toBe(true);
    const offline = engineUnavailable('You are offline.', fallback, new Error('fetch'));
    expect(offline.message).toBe('You are offline.');
    expect(canRetry(offline)).toBe(true);

    vi.stubGlobal('navigator', { onLine: true });
    const online = engineUnavailable('You are offline.', fallback, new Error('fetch'));
    expect(online.message).toBe('Could not start.');
    expect(canRetry(online)).toBe(false);
  });

  it('counts a browser that cannot say as online', () => {
    vi.stubGlobal('navigator', undefined);
    expect(browserOffline()).toBe(false);
  });
});
