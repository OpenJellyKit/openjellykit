/**
 * Decodes one HEIF file, then waits to be terminated: heif.ts starts a fresh
 * worker for every job and ends it afterwards, which gives all of the
 * decoder's memory back.
 *
 * libheif is not bundled: its script and binary are fetched from /vendor/heif/
 * by URL, unmodified, like the other engines, so they are checked against
 * vendor-manifest.json and saved for offline use by the service worker.
 */
import { decodeWithLibheif, HeifDecodeError, type LibHeif } from './heif-decode';
import type { HeifWorkerMessage, HeifWorkerRequest } from './heif-protocol';

type Factory = (options: { wasmBinary: ArrayBuffer }) => LibHeif;

/**
 * The script is Emscripten's classic wrapper, which hands its factory to
 * CommonJS or AMD and otherwise leaves it in a global. Imported as a module,
 * that global stays private to the module, so for the moment of the import
 * this worker looks like an AMD loader and receives the factory that way.
 */
async function loadFactory(scriptUrl: string): Promise<Factory> {
  let factory: Factory | undefined;
  const define = Object.assign(
    (_dependencies: unknown, make: () => Factory) => {
      factory = make();
    },
    { amd: true },
  );
  const scope = globalThis as { define?: unknown };
  scope.define = define;
  try {
    await import(
      /* webpackIgnore: true */ /* turbopackIgnore: true */ /* @vite-ignore */ scriptUrl
    );
  } finally {
    delete scope.define;
  }
  if (!factory) throw new Error(`${scriptUrl} did not provide libheif`);
  return factory;
}

async function start(request: HeifWorkerRequest): Promise<LibHeif> {
  const [factory, binary] = await Promise.all([
    loadFactory(request.scriptUrl),
    fetch(request.wasmUrl).then((response) => {
      if (!response.ok) throw new Error(`${request.wasmUrl}: HTTP ${response.status}`);
      return response.arrayBuffer();
    }),
  ]).catch((error: unknown) => {
    if (error instanceof HeifDecodeError) throw error;
    throw new HeifDecodeError('start', error instanceof Error ? error.message : String(error));
  });
  return factory({ wasmBinary: binary });
}

function post(message: HeifWorkerMessage, transfer: Transferable[] = []): void {
  (self as unknown as Worker).postMessage(message, transfer);
}

self.onmessage = (event: MessageEvent<HeifWorkerRequest>) => {
  const request = event.data;
  void start(request)
    .then((lib) => {
      const images = decodeWithLibheif(lib, request.bytes, request.options);
      post(
        { type: 'done', images },
        images.map((image) => image.data.buffer),
      );
    })
    .catch((error: unknown) => {
      const known =
        error instanceof HeifDecodeError
          ? error
          : new HeifDecodeError('start', error instanceof Error ? error.message : String(error));
      post({ type: 'failed', kind: known.kind, reason: known.message, pixels: known.pixels });
    });
};
