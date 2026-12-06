/*
 * The real qpdf engine, run in Node the way src/lib/vendor/qpdf.test.ts runs
 * it, behind the engine's `SecurityEngine` interface. The site runs the same
 * jobs in a worker through `runQpdf`; only the transport differs.
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import { abortError } from '@/lib/errors';
import {
  check,
  checkResult,
  executeQpdf,
  qpdfArgv,
  writeResult,
  type QpdfFactory,
  type QpdfJob,
} from '@/lib/vendor/qpdf-jobs';
import type { SecurityEngine } from './run';

const require = createRequire(import.meta.url);
const packageDir = path.dirname(require.resolve('@neslinesli93/qpdf-wasm/package.json'));
const loadFactory = async () => require('@neslinesli93/qpdf-wasm') as QpdfFactory;
const wasmUrl = path.join(packageDir, 'dist', 'qpdf.wasm');

async function bytesOf(input: Blob | Uint8Array): Promise<Uint8Array> {
  return input instanceof Uint8Array ? input : new Uint8Array(await input.arrayBuffer());
}

async function execute(job: QpdfJob, input: Blob | Uint8Array, password?: string) {
  return executeQpdf(
    {
      argv: qpdfArgv(job, password),
      input: await bytesOf(input),
      readOutput: job.kind !== 'check',
      wasmUrl,
    },
    loadFactory,
  );
}

/** Every job that is run, in order, for tests that count them. */
export const jobLog: { kind: QpdfJob['kind']; password?: string }[] = [];

export const nodeEngine: SecurityEngine = {
  async check(input, password, signal) {
    if (signal?.aborted) throw abortError();
    const job = check();
    jobLog.push({ kind: 'check', password });
    return checkResult(job, await execute(job, input, password), password);
  },
  async write(job, input, password, signal, onProgress) {
    if (signal?.aborted) throw abortError();
    jobLog.push({ kind: job.kind, password });
    const run = await execute(job, input, password);
    onProgress?.(1);
    return writeResult(job, run, password);
  },
};
