/**
 * Runs one qpdf job, then waits to be terminated: qpdf.ts starts a fresh
 * worker for every job and ends it afterwards, which is what gives all of the
 * engine's memory back.
 *
 * The engine is not bundled: its script and binary are served from
 * /vendor/qpdf/ like the other engines, so they are checked against
 * vendor-manifest.json and saved for offline use by the service worker.
 */
import { executeQpdf } from './qpdf-jobs';
import type { QpdfFactory, QpdfWorkerMessage, QpdfWorkerRequest } from './qpdf-jobs';

/**
 * The script is Emscripten's classic wrapper, which hands its factory to
 * CommonJS or AMD and otherwise leaves it in a global. Imported as a module,
 * that global stays private to the module, so for the moment of the import
 * this worker looks like an AMD loader and receives the factory that way.
 */
async function loadFactory(scriptUrl: string): Promise<QpdfFactory> {
  let factory: QpdfFactory | undefined;
  const define = Object.assign(
    (_dependencies: unknown, make: () => QpdfFactory) => {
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
  if (!factory) throw new Error(`${scriptUrl} did not provide the qpdf program`);
  return factory;
}

function post(message: QpdfWorkerMessage, transfer: Transferable[] = []): void {
  (self as unknown as Worker).postMessage(message, transfer);
}

self.onmessage = (event: MessageEvent<QpdfWorkerRequest>) => {
  const request = event.data;
  void executeQpdf(
    request,
    () => loadFactory(request.scriptUrl),
    (fraction) => post({ type: 'progress', fraction }),
  ).then((run) => post({ type: 'done', run }, run.output ? [run.output.buffer] : []));
};
