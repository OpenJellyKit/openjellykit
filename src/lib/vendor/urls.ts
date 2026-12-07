/**
 * Same-origin URLs of the engine assets that scripts/copy-vendor.mjs places in
 * public/vendor/. This is the only file that knows these paths.
 */
const BASE = '/vendor';

export const vendorUrls = {
  pdfjs: {
    worker: `${BASE}/pdfjs/pdf.worker.min.mjs`,
    cmaps: `${BASE}/pdfjs/cmaps/`,
    standardFonts: `${BASE}/pdfjs/standard_fonts/`,
    wasm: `${BASE}/pdfjs/wasm/`,
    iccs: `${BASE}/pdfjs/iccs/`,
  },
  qpdf: {
    script: `${BASE}/qpdf/qpdf.js`,
    wasm: `${BASE}/qpdf/qpdf.wasm`,
  },
  // LGPL libraries, each served as its own unmodified file and loaded by URL
  // in a worker; their packages are never imported (docs/DEPENDENCIES.md).
  mp3: {
    wasm: `${BASE}/mp3/mp3.wasm`,
  },
  heif: {
    script: `${BASE}/heif/libheif.js`,
    wasm: `${BASE}/heif/libheif.wasm`,
  },
  tesseract: {
    worker: `${BASE}/tesseract/worker.min.js`,
    core: `${BASE}/tesseract/core`,
    lang: `${BASE}/tesseract/lang`,
  },
} as const;

/** Makes a vendor path absolute, which workers and wasm loaders require. */
export function absoluteVendorUrl(path: string): string {
  return new URL(path, globalThis.location?.origin ?? 'http://localhost').href;
}

/**
 * Downloads a same-origin asset while reporting progress, and returns it as a
 * blob: URL. Used for large wasm binaries so people see how far along the
 * one-off download is.
 */
export async function fetchAsBlobUrl(
  path: string,
  type: string,
  onProgress?: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<string> {
  const response = await fetch(absoluteVendorUrl(path), { signal });
  if (!response.ok || !response.body) {
    throw new Error(`Could not load ${path} (${response.status})`);
  }
  const total = Number(response.headers.get('content-length') ?? 0);
  const reader = response.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let received = 0;
  try {
    for (;;) {
      if (signal?.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError');
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value as Uint8Array<ArrayBuffer>);
      received += value.length;
      if (total > 0) onProgress?.(Math.min(1, received / total));
    }
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    throw error;
  }
  onProgress?.(1);
  return URL.createObjectURL(new Blob(chunks, { type }));
}
