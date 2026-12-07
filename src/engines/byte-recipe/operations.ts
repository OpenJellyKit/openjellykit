/*
 * The operation runners. Every operation takes bytes and gives bytes; none is
 * home-made cryptography: each calls Web Crypto or an installed library
 * (hash-wasm, @noble/hashes, @noble/ciphers, fflate) or another engine of this
 * site (base64, byte-codec, secure-random, password-encryption).
 *
 * Kept separate from catalog.ts so UI pages that only display or edit recipes
 * tree-shake these implementations out and leave execution inside the worker.
 */
import { base64ToBytes, bytesToBase64 } from '@/engines/base64';
import { hexToBytes } from '@/engines/secure-random';
import { ToolError, isAbortError, throwIfAborted } from '@/lib/errors';
import { formatBytes } from '@/lib/format';
import {
  MAX_RETAINED_BYTES,
  MAX_STEP_OUTPUT_BYTES,
  defaultParams,
  getOperation,
  hexBytes,
  isUtf8,
  paramProblem,
  reasonOf,
  type Operation,
  type ParamValues,
  type RecipeFailure,
  type RecipeRun,
  type RecipeStep,
  type RunOptions,
  type StepResult,
} from './catalog';
import type { CompressionFormat } from './compression';
import { s } from './strings';

export type OperationRunner = (
  input: Uint8Array,
  values: ParamValues,
  signal?: AbortSignal,
) => Promise<Uint8Array>;

// ---------------------------------------------------------------------------
// Helpers

function text(values: ParamValues, name: string): string {
  const value = values[name];
  return typeof value === 'string' ? value : '';
}

function integer(values: ParamValues, name: string): number {
  const value = values[name];
  return typeof value === 'number' ? value : Number.NaN;
}

/** Bytes as an ArrayBuffer-backed array, which Web Crypto's types ask for. */
function own(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  return bytes.buffer instanceof ArrayBuffer
    ? (bytes as Uint8Array<ArrayBuffer>)
    : new Uint8Array(bytes);
}

function subtle(): SubtleCrypto {
  const candidate = (globalThis as { crypto?: Crypto }).crypto;
  if (!candidate?.subtle) throw new ToolError(s.noWebCrypto);
  return candidate.subtle;
}

/** Bytes read as text for the decoders; anything that is not UTF-8 shows as U+FFFD and is refused there. */
function asText(bytes: Uint8Array): string {
  return new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes);
}

const loadByteCodec = () => import('@/engines/byte-codec');

async function hexParam(
  values: ParamValues,
  name: string,
  noun: string,
): Promise<Uint8Array<ArrayBuffer>> {
  const written = text(values, name);
  if (written.trim() === '') return new Uint8Array(0);
  const { parseBytes } = await loadByteCodec();
  try {
    return own(parseBytes(written, 'hex'));
  } catch (error) {
    if (error instanceof ToolError) throw new ToolError(s.paramNotHex(noun, reasonOf(error)));
    throw error;
  }
}

async function requiredHex(
  values: ParamValues,
  name: string,
  noun: string,
): Promise<Uint8Array<ArrayBuffer>> {
  const bytes = await hexParam(values, name, noun);
  if (bytes.length === 0) throw new ToolError(s.paramEmpty(noun));
  return bytes;
}

async function aesKey(values: ParamValues): Promise<Uint8Array<ArrayBuffer>> {
  const key = await requiredHex(values, 'key', s.nKey);
  if (key.length !== 16 && key.length !== 24 && key.length !== 32) {
    throw new ToolError(s.aesKeyLength(key.length));
  }
  return key;
}

async function block(
  values: ParamValues,
  name: string,
  noun: string,
): Promise<Uint8Array<ArrayBuffer>> {
  const bytes = await requiredHex(values, name, noun);
  if (bytes.length !== 16) throw new ToolError(s.ivLength(noun, bytes.length));
  return bytes;
}

async function textOrHex(
  values: ParamValues,
  formatName: string,
  name: string,
  noun: string,
): Promise<Uint8Array<ArrayBuffer>> {
  return text(values, formatName) === 'hex'
    ? hexParam(values, name, noun)
    : new TextEncoder().encode(text(values, name));
}

// ---------------------------------------------------------------------------
// Encoding & decoding

// RFC 3986 unreserved characters: A-Z a-z 0-9 - . _ ~
function unreserved(byte: number): boolean {
  return (
    (byte >= 0x30 && byte <= 0x39) ||
    (byte >= 0x41 && byte <= 0x5a) ||
    (byte >= 0x61 && byte <= 0x7a) ||
    byte === 0x2d ||
    byte === 0x2e ||
    byte === 0x5f ||
    byte === 0x7e
  );
}

const HEX_UPPER = '0123456789ABCDEF';

function percentEncode(input: Uint8Array, plusForSpace: boolean): Uint8Array {
  const out = new Uint8Array(input.length * 3);
  let at = 0;
  for (const byte of input) {
    if (unreserved(byte)) {
      out[at++] = byte;
    } else if (byte === 0x20 && plusForSpace) {
      out[at++] = 0x2b;
    } else {
      out[at++] = 0x25;
      out[at++] = HEX_UPPER.charCodeAt(byte >> 4);
      out[at++] = HEX_UPPER.charCodeAt(byte & 15);
    }
  }
  return out.slice(0, at);
}

function hexValue(byte: number | undefined): number {
  if (byte === undefined) return -1;
  if (byte >= 0x30 && byte <= 0x39) return byte - 0x30;
  if (byte >= 0x41 && byte <= 0x46) return byte - 0x37;
  if (byte >= 0x61 && byte <= 0x66) return byte - 0x57;
  return -1;
}

function percentDecode(input: Uint8Array, plusAsSpace: boolean): Uint8Array {
  const out = new Uint8Array(input.length);
  let at = 0;
  for (let index = 0; index < input.length; index += 1) {
    const byte = input[index] ?? 0;
    if (byte === 0x25) {
      const high = hexValue(input[index + 1]);
      const low = hexValue(input[index + 2]);
      if (high < 0 || low < 0) throw new ToolError(urlEscapeError(input, index));
      out[at++] = high * 16 + low;
      index += 2;
    } else if (byte === 0x2b && plusAsSpace) {
      out[at++] = 0x20;
    } else {
      out[at++] = byte;
    }
  }
  return out.slice(0, at);
}

function urlEscapeError(input: Uint8Array, index: number): string {
  const shown = asText(input.subarray(index, index + 3));
  return s.badPercent(shown, index + 1);
}

/** Hex text to bytes: the plain form quickly, anything with separators or prefixes through byte-codec. */
async function decodeHexText(written: string): Promise<Uint8Array> {
  if (/^[\s0-9a-f]*$/i.test(written) && written.split(/\s+/).every((t) => t.length % 2 === 0)) {
    return hexToBytes(written);
  }
  const { parseBytes } = await loadByteCodec();
  return parseBytes(written, 'hex');
}

const SEPARATORS: Record<string, string> = { none: '', space: ' ', colon: ':' };

// ---------------------------------------------------------------------------
// Hashes, AES & compression

const loadWasmHashes = () => import('./wasm-hashes').then((module) => module.wasmHashes);
const loadAes = () => import('@noble/ciphers/aes.js');

function webDigestRunner(algorithm: 'SHA-1' | 'SHA-256' | 'SHA-384' | 'SHA-512'): OperationRunner {
  return async (input) => new Uint8Array(await subtle().digest(algorithm, own(input)));
}

async function gcmNonce(values: ParamValues): Promise<Uint8Array<ArrayBuffer>> {
  const nonce = await requiredHex(values, 'nonce', s.nNonce);
  if (nonce.length !== 12 && nonce.length !== 16) throw new ToolError(s.nonceLength(nonce.length));
  return nonce;
}

async function checksums() {
  const wasm = await loadWasmHashes();
  return { crc32: wasm.crc32, adler32: wasm.adler32 };
}

function compressRunner(format: CompressionFormat): OperationRunner {
  return async (input, values) => {
    const { compress } = await import('./compression');
    return compress(format, input, integer(values, 'level'));
  };
}

function decompressRunner(format: CompressionFormat): OperationRunner {
  return async (input, _values, signal) => {
    const [sums, { decompress }] = await Promise.all([checksums(), import('./compression')]);
    throwIfAborted(signal);
    return decompress(format, input, MAX_STEP_OUTPUT_BYTES, sums, signal);
  };
}

/** Every operation runner, keyed by its operation id from `OPERATIONS`. */
export const OPERATION_RUNNERS: Readonly<Record<string, OperationRunner>> = {
  'base64-encode': async (input, values) =>
    new TextEncoder().encode(bytesToBase64(input, text(values, 'alphabet') === 'url')),
  'hex-encode': async (input, values) =>
    hexBytes(input, text(values, 'case') === 'upper', SEPARATORS[text(values, 'separator')] ?? ''),
  'url-encode': async (input, values) => percentEncode(input, text(values, 'spaces') === 'plus'),
  'base64-decode': async (input) => base64ToBytes(asText(input)),
  'hex-decode': async (input) => decodeHexText(asText(input)),
  'url-decode': async (input, values) => percentDecode(input, text(values, 'plus') === 'space'),
  md5: async (input, _values, signal) => (await loadWasmHashes()).md5(input, signal),
  'sha-1': webDigestRunner('SHA-1'),
  'sha-256': webDigestRunner('SHA-256'),
  'sha-384': webDigestRunner('SHA-384'),
  'sha-512': webDigestRunner('SHA-512'),
  'sha3-256': async (input, _values, signal) => (await loadWasmHashes()).sha3_256(input, signal),
  blake2b: async (input, values, signal) =>
    (await loadWasmHashes()).blake2b(input, Number(text(values, 'bits')) || 512, signal),
  blake3: async (input, _values, signal) => (await loadWasmHashes()).blake3(input, signal),
  crc32: async (input, _values, signal) => (await loadWasmHashes()).crc32(input, signal),
  hmac: async (input, values) => {
    const key = await textOrHex(values, 'keyFormat', 'key', s.nKey);
    if (key.length === 0) throw new ToolError(s.paramEmpty(s.nKey));
    const [{ hmac }, { sha256, sha512 }] = await Promise.all([
      import('@noble/hashes/hmac.js'),
      import('@noble/hashes/sha2.js'),
    ]);
    return hmac(text(values, 'hash') === 'sha-512' ? sha512 : sha256, key, input);
  },
  'pbkdf2-sha256': async (input, values) => {
    const password =
      text(values, 'passwordFrom') === 'field'
        ? new TextEncoder().encode(text(values, 'password'))
        : own(input);
    if (password.length === 0) throw new ToolError(s.pbkdf2NoPassword);
    const salt = await textOrHex(values, 'saltFormat', 'salt', s.nSalt);
    const crypto = subtle();
    const material = await crypto.importKey('raw', password, 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: integer(values, 'iterations') },
      material,
      integer(values, 'length') * 8,
    );
    return new Uint8Array(bits);
  },
  'aes-gcm-encrypt': async (input, values) => {
    const key = await aesKey(values);
    const nonce = await gcmNonce(values);
    const aad = await hexParam(values, 'aad', s.nAad);
    const { gcm } = await loadAes();
    return gcm(key, nonce, aad.length > 0 ? aad : undefined).encrypt(input);
  },
  'aes-cbc-encrypt': async (input, values) => {
    const key = await aesKey(values);
    const iv = await block(values, 'iv', s.nIv);
    const disablePadding = text(values, 'padding') === 'none';
    if (disablePadding && input.length % 16 !== 0) {
      throw new ToolError(s.cbcNoPaddingBlocks(input.length));
    }
    const { cbc } = await loadAes();
    return cbc(key, iv, { disablePadding }).encrypt(input);
  },
  'aes-ctr-encrypt': async (input, values) => {
    const key = await aesKey(values);
    const counter = await block(values, 'counter', s.nCounter);
    const { ctr } = await loadAes();
    return ctr(key, counter).encrypt(input);
  },
  'envelope-encrypt': async (input, values, signal) => {
    const { encryptBytes } = await import('@/engines/password-encryption');
    return encryptBytes(input, text(values, 'password'), { kind: 'text' }, { signal });
  },
  'aes-gcm-decrypt': async (input, values) => {
    const key = await aesKey(values);
    const nonce = await gcmNonce(values);
    const aad = await hexParam(values, 'aad', s.nAad);
    if (input.length < 16) throw new ToolError(s.gcmTooShort);
    const { gcm } = await loadAes();
    try {
      return gcm(key, nonce, aad.length > 0 ? aad : undefined).decrypt(input);
    } catch {
      throw new ToolError(s.gcmTag);
    }
  },
  'aes-cbc-decrypt': async (input, values) => {
    const key = await aesKey(values);
    const iv = await block(values, 'iv', s.nIv);
    const disablePadding = text(values, 'padding') === 'none';
    if (input.length % 16 !== 0) throw new ToolError(s.cbcBlocks(input.length));
    if (!disablePadding && input.length === 0) throw new ToolError(s.cbcEmpty);
    const { cbc } = await loadAes();
    try {
      return cbc(key, iv, { disablePadding }).decrypt(input);
    } catch {
      throw new ToolError(s.cbcPadding);
    }
  },
  'aes-ctr-decrypt': async (input, values) => {
    const key = await aesKey(values);
    const counter = await block(values, 'counter', s.nCounter);
    const { ctr } = await loadAes();
    return ctr(key, counter).decrypt(input);
  },
  'envelope-decrypt': async (input, values, signal) => {
    const { decryptBytes } = await import('@/engines/password-encryption');
    return (await decryptBytes(input, text(values, 'password'), { signal })).bytes;
  },
  'gzip-compress': compressRunner('gzip'),
  'zlib-compress': compressRunner('zlib'),
  'deflate-compress': compressRunner('deflate'),
  'gzip-decompress': decompressRunner('gzip'),
  'zlib-decompress': decompressRunner('zlib'),
  'deflate-decompress': decompressRunner('deflate'),
};

function getRunner(id: string): OperationRunner | undefined {
  return Object.hasOwn(OPERATION_RUNNERS, id) ? OPERATION_RUNNERS[id] : undefined;
}

// ---------------------------------------------------------------------------
// Running

/** Runs one operation. Its ToolError comes back naming the operation. */
export async function runOperation(
  operation: Operation,
  input: Uint8Array,
  params: ParamValues,
  signal?: AbortSignal,
): Promise<Uint8Array> {
  const run = getRunner(operation.id);
  if (!run) throw new ToolError(s.unknownOp(1, operation.id));
  try {
    return await run(input, params, signal);
  } catch (error) {
    if (isAbortError(error)) throw error;
    if (error instanceof ToolError) {
      throw new ToolError(s.opFailed(operation.label, reasonOf(error)));
    }
    throw error;
  }
}

function failure(index: number, operation: Operation | undefined, op: string, reason: string) {
  const label = operation?.label ?? op;
  return { step: index, op, reason, message: s.stepFailed(index + 1, label, reason) };
}

/**
 * Runs the enabled steps in order. Stops at the first step that fails, naming
 * it, and keeps the outputs of the steps before it. Rejects only when the
 * signal aborts.
 */
export async function runRecipe(
  input: Uint8Array,
  steps: readonly RecipeStep[],
  options: RunOptions = {},
): Promise<RecipeRun> {
  const { signal, onProgress } = options;
  const now = options.now ?? (() => performance.now());
  const results: StepResult[] = steps.map(() => ({
    status: 'not-run',
    output: null,
    utf8: false,
    ms: 0,
  }));
  let current = input;
  let currentUtf8: boolean | null = null;
  let retained = input.length;
  let failed: RecipeFailure | null = null;

  const total = steps.length;
  for (let index = 0; index < total; index += 1) {
    const step = steps[index];
    const result = results[index];
    if (!step || !result) continue;
    if (!step.enabled) {
      result.status = 'skipped';
      continue;
    }
    throwIfAborted(signal);
    await onProgress?.({ step: index, total, fraction: index / Math.max(1, total) });
    throwIfAborted(signal);

    const operation = getOperation(step.op);
    const run = operation ? getRunner(operation.id) : undefined;
    const started = now();
    try {
      if (!operation || !run) throw new ToolError(s.unknownOp(index + 1, step.op));
      const params = { ...defaultParams(operation), ...step.params };
      for (const param of operation.params) {
        const problem = paramProblem(param, params[param.name]);
        if (problem) throw new ToolError(problem);
      }
      const expected = operation.maxOutput(current.length, params);
      if (expected > MAX_STEP_OUTPUT_BYTES) {
        throw new ToolError(s.outputTooLarge(formatBytes(MAX_STEP_OUTPUT_BYTES)));
      }
      if (retained + expected > MAX_RETAINED_BYTES) {
        throw new ToolError(s.retainedTooLarge(formatBytes(MAX_RETAINED_BYTES)));
      }
      const output = await run(current, params, signal);
      if (output.length > MAX_STEP_OUTPUT_BYTES) {
        throw new ToolError(s.outputTooLarge(formatBytes(MAX_STEP_OUTPUT_BYTES)));
      }
      if (retained + output.length > MAX_RETAINED_BYTES) {
        throw new ToolError(s.retainedTooLarge(formatBytes(MAX_RETAINED_BYTES)));
      }
      throwIfAborted(signal);
      retained += output.length;
      result.status = 'done';
      result.output = output;
      result.utf8 = isUtf8(output);
      result.ms = now() - started;
      current = output;
      currentUtf8 = result.utf8;
    } catch (error) {
      if (isAbortError(error)) throw error;
      const reason =
        error instanceof ToolError
          ? reasonOf(error)
          : s.unexpected(error instanceof Error ? error.message : String(error));
      result.status = 'failed';
      result.ms = now() - started;
      failed = failure(index, operation, step.op, reason);
      break;
    }
  }
  await onProgress?.({ step: total, total, fraction: 1 });
  return {
    steps: results,
    output: current,
    utf8: currentUtf8 ?? isUtf8(current),
    failure: failed,
  };
}
