/*
 * The operation registry. Every operation takes bytes and gives bytes; none is
 * home-made cryptography: each calls Web Crypto or an installed library
 * (hash-wasm, @noble/hashes, @noble/ciphers, fflate) or another engine of this
 * site (base64, byte-codec, secure-random, password-encryption).
 *
 * Libraries, and the engines only a run needs, are loaded with import() inside
 * `run`, so the registry itself (ids, labels, parameters) costs a page little.
 */
import { base64ToBytes, bytesToBase64 } from '@/engines/base64';
import { bytesToHex, hexToBytes } from '@/engines/secure-random';
import { ToolError, throwIfAborted } from '@/lib/errors';
import type { CompressionFormat } from './compression';
import { s } from './strings';

export type OperationCategory =
  | 'encode'
  | 'decode'
  | 'hash'
  | 'mac'
  | 'derive'
  | 'encrypt'
  | 'decrypt'
  | 'compress'
  | 'decompress';

export const CATEGORIES: readonly { id: OperationCategory; label: string }[] = [
  { id: 'encode', label: s.catEncode },
  { id: 'decode', label: s.catDecode },
  { id: 'hash', label: s.catHash },
  { id: 'mac', label: s.catMac },
  { id: 'derive', label: s.catDerive },
  { id: 'encrypt', label: s.catEncrypt },
  { id: 'decrypt', label: s.catDecrypt },
  { id: 'compress', label: s.catCompress },
  { id: 'decompress', label: s.catDecompress },
];

export type ParamValue = string | number;
export type ParamValues = Readonly<Record<string, ParamValue>>;

type ParamBase = {
  name: string;
  label: string;
  help?: string;
  /** Shown only when this returns true; the value is kept (and validated) either way. */
  when?: (values: ParamValues) => boolean;
};

export type ChoiceParam = ParamBase & {
  kind: 'choice';
  options: readonly { value: string; label: string }[];
  default: string;
};

export type IntegerParam = ParamBase & {
  kind: 'integer';
  default: number;
  min: number;
  max: number;
  unit?: string;
};

export type TextParam = ParamBase & {
  kind: 'text';
  default: string;
  maxLength: number;
  /** Shown in a monospace font. */
  mono?: boolean;
  /** A key or password: warned about before a recipe holding it is copied. */
  secret?: boolean;
  /** Offers random hex of this many bytes, from crypto.getRandomValues. */
  randomBytes?: number | ((values: ParamValues) => number);
};

export type ParamSpec = ChoiceParam | IntegerParam | TextParam;

export type Operation = {
  id: string;
  category: OperationCategory;
  label: string;
  summary: string;
  params: readonly ParamSpec[];
  /** A file extension that suits this step's output, when the recipe ends with it. */
  extension?: string;
  /** The most bytes the step can produce from `inputLength` bytes, checked before it runs. */
  maxOutput: (inputLength: number, values: ParamValues) => number;
  run(input: Uint8Array, values: ParamValues, signal?: AbortSignal): Promise<Uint8Array>;
};

/** The most bytes one step may produce, decompression included. */
export const MAX_STEP_OUTPUT_BYTES = 64 * 1024 * 1024;

const KEY_CHARS = 4096;
const PASSWORD_CHARS = 1024;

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

/** A ToolError's message and detail as one sentence pair. */
export function reasonOf(error: ToolError): string {
  return error.detail ? `${error.message} ${error.detail}` : error.message;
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

/** Random key length: the current key's, when it is a valid AES key, else 256 bits. */
function aesKeyBytes(values: ParamValues): number {
  const digits = text(values, 'key').replace(/^0x|[\s:,]/gi, '');
  const bytes = /^[0-9a-f]*$/i.test(digits) ? digits.length / 2 : 0;
  return bytes === 16 || bytes === 24 ? bytes : 32;
}

const same = (inputLength: number) => inputLength + 64;
const digestSize = () => 64;

// ---------------------------------------------------------------------------
// Parameters shared by several operations

const formatOptions = [
  { value: 'text', label: s.pFormatText },
  { value: 'hex', label: s.pFormatHex },
] as const;

const aesKeyParam: TextParam = {
  kind: 'text',
  name: 'key',
  label: s.pKey,
  help: s.pKeyHexHelp,
  default: '',
  maxLength: KEY_CHARS,
  mono: true,
  secret: true,
  randomBytes: aesKeyBytes,
};

const nonceParam: TextParam = {
  kind: 'text',
  name: 'nonce',
  label: s.pNonce,
  help: s.pNonceHelp,
  default: '',
  maxLength: KEY_CHARS,
  mono: true,
  randomBytes: 12,
};

const aadParam: TextParam = {
  kind: 'text',
  name: 'aad',
  label: s.pAad,
  help: s.pAadHelp,
  default: '',
  maxLength: KEY_CHARS,
  mono: true,
};

const ivParam: TextParam = {
  kind: 'text',
  name: 'iv',
  label: s.pIv,
  help: s.pIvHelp,
  default: '',
  maxLength: KEY_CHARS,
  mono: true,
  randomBytes: 16,
};

const counterParam: TextParam = {
  kind: 'text',
  name: 'counter',
  label: s.pCounter,
  help: s.pCounterHelp,
  default: '',
  maxLength: KEY_CHARS,
  mono: true,
  randomBytes: 16,
};

const paddingParam: ChoiceParam = {
  kind: 'choice',
  name: 'padding',
  label: s.pPadding,
  options: [
    { value: 'pkcs7', label: s.pPaddingPkcs7 },
    { value: 'none', label: s.pPaddingNone },
  ],
  default: 'pkcs7',
};

const passwordParam: TextParam = {
  kind: 'text',
  name: 'password',
  label: s.pPassword,
  default: '',
  maxLength: PASSWORD_CHARS,
  secret: true,
};

const levelParam: IntegerParam = {
  kind: 'integer',
  name: 'level',
  label: s.pLevel,
  default: 6,
  min: 0,
  max: 9,
};

// ---------------------------------------------------------------------------
// Encoding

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

function hexWithSeparator(bytes: Uint8Array, upper: boolean, separator: string): string {
  const plain = bytesToHex(bytes, upper);
  if (separator === '' || bytes.length < 2) return plain;
  const pairs: string[] = new Array<string>(bytes.length);
  for (let index = 0; index < bytes.length; index += 1) {
    pairs[index] = plain.slice(index * 2, index * 2 + 2);
  }
  return pairs.join(separator);
}

const SEPARATORS: Record<string, string> = { none: '', space: ' ', colon: ':' };

/** Bytes per piece of hex: one string for a whole file costs dozens of bytes of memory per byte. */
const HEX_PIECE = 64 * 1024;

/** Hex as UTF-8 bytes, written a piece at a time straight into the output. */
export function hexBytes(bytes: Uint8Array, upper = false, separator = ''): Uint8Array {
  if (bytes.length === 0) return new Uint8Array(0);
  const out = new Uint8Array(bytes.length * (2 + separator.length) - separator.length);
  const encoder = new TextEncoder();
  let at = 0;
  for (let offset = 0; offset < bytes.length; offset += HEX_PIECE) {
    const piece = hexWithSeparator(bytes.subarray(offset, offset + HEX_PIECE), upper, separator);
    at += encoder.encodeInto(offset === 0 ? piece : separator + piece, out.subarray(at)).written;
  }
  return out;
}

const encoders: Operation[] = [
  {
    id: 'base64-encode',
    category: 'encode',
    label: s.opBase64Encode,
    summary: s.opBase64EncodeSummary,
    extension: 'txt',
    params: [
      {
        kind: 'choice',
        name: 'alphabet',
        label: s.pAlphabet,
        options: [
          { value: 'standard', label: s.pAlphabetStandard },
          { value: 'url', label: s.pAlphabetUrl },
        ],
        default: 'standard',
      },
    ],
    maxOutput: (n) => Math.ceil(n / 3) * 4,
    run: async (input, values) =>
      new TextEncoder().encode(bytesToBase64(input, text(values, 'alphabet') === 'url')),
  },
  {
    id: 'hex-encode',
    category: 'encode',
    label: s.opHexEncode,
    summary: s.opHexEncodeSummary,
    extension: 'txt',
    params: [
      {
        kind: 'choice',
        name: 'case',
        label: s.pCase,
        options: [
          { value: 'lower', label: s.pLower },
          { value: 'upper', label: s.pUpper },
        ],
        default: 'lower',
      },
      {
        kind: 'choice',
        name: 'separator',
        label: s.pSeparator,
        options: [
          { value: 'none', label: s.pSepNone },
          { value: 'space', label: s.pSepSpace },
          { value: 'colon', label: s.pSepColon },
        ],
        default: 'none',
      },
    ],
    maxOutput: (n, values) => n * (text(values, 'separator') === 'none' ? 2 : 3),
    run: async (input, values) =>
      hexBytes(
        input,
        text(values, 'case') === 'upper',
        SEPARATORS[text(values, 'separator')] ?? '',
      ),
  },
  {
    id: 'url-encode',
    category: 'encode',
    label: s.opUrlEncode,
    summary: s.opUrlEncodeSummary,
    extension: 'txt',
    params: [
      {
        kind: 'choice',
        name: 'spaces',
        label: s.pSpaces,
        options: [
          { value: 'percent', label: s.pSpacesPercent },
          { value: 'plus', label: s.pSpacesPlus },
        ],
        default: 'percent',
      },
    ],
    maxOutput: (n) => n * 3,
    run: async (input, values) => percentEncode(input, text(values, 'spaces') === 'plus'),
  },
];

const decoders: Operation[] = [
  {
    id: 'base64-decode',
    category: 'decode',
    label: s.opBase64Decode,
    summary: s.opBase64DecodeSummary,
    params: [],
    maxOutput: same,
    run: async (input) => base64ToBytes(asText(input)),
  },
  {
    id: 'hex-decode',
    category: 'decode',
    label: s.opHexDecode,
    summary: s.opHexDecodeSummary,
    params: [],
    maxOutput: same,
    run: async (input) => decodeHexText(asText(input)),
  },
  {
    id: 'url-decode',
    category: 'decode',
    label: s.opUrlDecode,
    summary: s.opUrlDecodeSummary,
    params: [
      {
        kind: 'choice',
        name: 'plus',
        label: s.pPlus,
        options: [
          { value: 'keep', label: s.pPlusKeep },
          { value: 'space', label: s.pPlusSpace },
        ],
        default: 'keep',
      },
    ],
    maxOutput: same,
    run: async (input, values) => percentDecode(input, text(values, 'plus') === 'space'),
  },
];

// ---------------------------------------------------------------------------
// Hashes: the digest as raw bytes, so a following step chooses how to write it.

const loadWasmHashes = () => import('./wasm-hashes').then((module) => module.wasmHashes);

function webDigest(
  id: string,
  label: string,
  summary: string,
  algorithm: 'SHA-1' | 'SHA-256' | 'SHA-384' | 'SHA-512',
): Operation {
  return {
    id,
    category: 'hash',
    label,
    summary,
    params: [],
    maxOutput: digestSize,
    run: async (input) => new Uint8Array(await subtle().digest(algorithm, own(input))),
  };
}

const hashes: Operation[] = [
  {
    id: 'md5',
    category: 'hash',
    label: s.opMd5,
    summary: s.opMd5Summary,
    params: [],
    maxOutput: digestSize,
    run: async (input, _values, signal) => (await loadWasmHashes()).md5(input, signal),
  },
  webDigest('sha-1', s.opSha1, s.opSha1Summary, 'SHA-1'),
  webDigest('sha-256', s.opSha256, s.opSha256Summary, 'SHA-256'),
  webDigest('sha-384', s.opSha384, s.opSha384Summary, 'SHA-384'),
  webDigest('sha-512', s.opSha512, s.opSha512Summary, 'SHA-512'),
  {
    id: 'sha3-256',
    category: 'hash',
    label: s.opSha3,
    summary: s.opSha3Summary,
    params: [],
    maxOutput: digestSize,
    run: async (input, _values, signal) => (await loadWasmHashes()).sha3_256(input, signal),
  },
  {
    id: 'blake2b',
    category: 'hash',
    label: s.opBlake2b,
    summary: s.opBlake2bSummary,
    params: [
      {
        kind: 'choice',
        name: 'bits',
        label: s.pDigestBits,
        options: [
          { value: '256', label: s.pBits(256) },
          { value: '384', label: s.pBits(384) },
          { value: '512', label: s.pBits(512) },
        ],
        default: '512',
      },
    ],
    maxOutput: digestSize,
    run: async (input, values, signal) =>
      (await loadWasmHashes()).blake2b(input, Number(text(values, 'bits')) || 512, signal),
  },
  {
    id: 'blake3',
    category: 'hash',
    label: s.opBlake3,
    summary: s.opBlake3Summary,
    params: [],
    maxOutput: digestSize,
    run: async (input, _values, signal) => (await loadWasmHashes()).blake3(input, signal),
  },
  {
    id: 'crc32',
    category: 'hash',
    label: s.opCrc32,
    summary: s.opCrc32Summary,
    params: [],
    maxOutput: digestSize,
    run: async (input, _values, signal) => (await loadWasmHashes()).crc32(input, signal),
  },
];

// ---------------------------------------------------------------------------
// HMAC and PBKDF2

const macs: Operation[] = [
  {
    id: 'hmac',
    category: 'mac',
    label: s.opHmac,
    summary: s.opHmacSummary,
    params: [
      {
        kind: 'choice',
        name: 'hash',
        label: s.pHash,
        options: [
          { value: 'sha-256', label: s.opSha256 },
          { value: 'sha-512', label: s.opSha512 },
        ],
        default: 'sha-256',
      },
      {
        kind: 'choice',
        name: 'keyFormat',
        label: s.pKeyFormat,
        options: formatOptions,
        default: 'text',
      },
      {
        kind: 'text',
        name: 'key',
        label: s.pKey,
        default: '',
        maxLength: KEY_CHARS,
        mono: true,
        secret: true,
        randomBytes: (values) => (text(values, 'hash') === 'sha-512' ? 64 : 32),
      },
    ],
    maxOutput: digestSize,
    run: async (input, values) => {
      const key = await textOrHex(values, 'keyFormat', 'key', s.nKey);
      if (key.length === 0) throw new ToolError(s.paramEmpty(s.nKey));
      const [{ hmac }, { sha256, sha512 }] = await Promise.all([
        import('@noble/hashes/hmac.js'),
        import('@noble/hashes/sha2.js'),
      ]);
      return hmac(text(values, 'hash') === 'sha-512' ? sha512 : sha256, key, input);
    },
  },
];

const derivations: Operation[] = [
  {
    id: 'pbkdf2-sha256',
    category: 'derive',
    label: s.opPbkdf2,
    summary: s.opPbkdf2Summary,
    extension: 'bin',
    params: [
      {
        kind: 'choice',
        name: 'passwordFrom',
        label: s.pPasswordFrom,
        options: [
          { value: 'input', label: s.pPasswordFromInput },
          { value: 'field', label: s.pPasswordFromField },
        ],
        default: 'input',
      },
      { ...passwordParam, when: (values) => values.passwordFrom === 'field' },
      {
        kind: 'choice',
        name: 'saltFormat',
        label: s.pSaltFormat,
        options: formatOptions,
        default: 'hex',
      },
      {
        kind: 'text',
        name: 'salt',
        label: s.pSalt,
        default: '',
        maxLength: KEY_CHARS,
        mono: true,
        randomBytes: 16,
      },
      {
        kind: 'integer',
        name: 'iterations',
        label: s.pIterations,
        default: 600_000,
        min: 1,
        max: 10_000_000,
      },
      {
        kind: 'integer',
        name: 'length',
        label: s.pLength,
        default: 32,
        min: 1,
        max: 1024,
        unit: s.pLengthUnit,
      },
    ],
    maxOutput: () => 1024,
    run: async (input, values) => {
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
  },
];

// ---------------------------------------------------------------------------
// AES (through @noble/ciphers, which takes 192-bit keys where some browsers' Web Crypto does not)

const loadAes = () => import('@noble/ciphers/aes.js');

async function gcmNonce(values: ParamValues): Promise<Uint8Array<ArrayBuffer>> {
  const nonce = await requiredHex(values, 'nonce', s.nNonce);
  if (nonce.length !== 12 && nonce.length !== 16) throw new ToolError(s.nonceLength(nonce.length));
  return nonce;
}

const encryption: Operation[] = [
  {
    id: 'aes-gcm-encrypt',
    category: 'encrypt',
    label: s.opGcmEncrypt,
    summary: s.opGcmEncryptSummary,
    extension: 'bin',
    params: [aesKeyParam, nonceParam, aadParam],
    maxOutput: (n) => n + 16,
    run: async (input, values) => {
      const key = await aesKey(values);
      const nonce = await gcmNonce(values);
      const aad = await hexParam(values, 'aad', s.nAad);
      const { gcm } = await loadAes();
      return gcm(key, nonce, aad.length > 0 ? aad : undefined).encrypt(input);
    },
  },
  {
    id: 'aes-cbc-encrypt',
    category: 'encrypt',
    label: s.opCbcEncrypt,
    summary: s.opCbcEncryptSummary,
    extension: 'bin',
    params: [aesKeyParam, ivParam, paddingParam],
    maxOutput: (n) => n + 16,
    run: async (input, values) => {
      const key = await aesKey(values);
      const iv = await block(values, 'iv', s.nIv);
      const disablePadding = text(values, 'padding') === 'none';
      if (disablePadding && input.length % 16 !== 0) {
        throw new ToolError(s.cbcNoPaddingBlocks(input.length));
      }
      const { cbc } = await loadAes();
      return cbc(key, iv, { disablePadding }).encrypt(input);
    },
  },
  {
    id: 'aes-ctr-encrypt',
    category: 'encrypt',
    label: s.opCtrEncrypt,
    summary: s.opCtrEncryptSummary,
    extension: 'bin',
    params: [aesKeyParam, counterParam],
    maxOutput: same,
    run: async (input, values) => {
      const key = await aesKey(values);
      const counter = await block(values, 'counter', s.nCounter);
      const { ctr } = await loadAes();
      return ctr(key, counter).encrypt(input);
    },
  },
  {
    id: 'envelope-encrypt',
    category: 'encrypt',
    label: s.opEnvelopeEncrypt,
    summary: s.opEnvelopeEncryptSummary,
    extension: 'enc',
    params: [passwordParam],
    // The header, the description record and 20 bytes of framing and tag per MiB.
    maxOutput: (n) => n + Math.ceil(n / (1024 * 1024)) * 20 + 4096,
    run: async (input, values, signal) => {
      const { encryptBytes } = await import('@/engines/password-encryption');
      return encryptBytes(input, text(values, 'password'), { kind: 'text' }, { signal });
    },
  },
];

const decryption: Operation[] = [
  {
    id: 'aes-gcm-decrypt',
    category: 'decrypt',
    label: s.opGcmDecrypt,
    summary: s.opGcmDecryptSummary,
    params: [aesKeyParam, { ...nonceParam, randomBytes: undefined }, aadParam],
    maxOutput: same,
    run: async (input, values) => {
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
  },
  {
    id: 'aes-cbc-decrypt',
    category: 'decrypt',
    label: s.opCbcDecrypt,
    summary: s.opCbcDecryptSummary,
    params: [aesKeyParam, { ...ivParam, randomBytes: undefined }, paddingParam],
    maxOutput: same,
    run: async (input, values) => {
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
  },
  {
    id: 'aes-ctr-decrypt',
    category: 'decrypt',
    label: s.opCtrDecrypt,
    summary: s.opCtrDecryptSummary,
    params: [aesKeyParam, { ...counterParam, randomBytes: undefined }],
    maxOutput: same,
    run: async (input, values) => {
      const key = await aesKey(values);
      const counter = await block(values, 'counter', s.nCounter);
      const { ctr } = await loadAes();
      return ctr(key, counter).decrypt(input);
    },
  },
  {
    id: 'envelope-decrypt',
    category: 'decrypt',
    label: s.opEnvelopeDecrypt,
    summary: s.opEnvelopeDecryptSummary,
    params: [passwordParam],
    maxOutput: same,
    run: async (input, values, signal) => {
      const { decryptBytes } = await import('@/engines/password-encryption');
      return (await decryptBytes(input, text(values, 'password'), { signal })).bytes;
    },
  },
];

// ---------------------------------------------------------------------------
// Compression

// Deflate's worst case adds 5 bytes per 16 KiB stored block, plus the headers and trailers.
const compressedBound = (n: number) => n + Math.ceil(n / 16_384) * 5 + 64;

async function checksums() {
  const wasm = await loadWasmHashes();
  return { crc32: wasm.crc32, adler32: wasm.adler32 };
}

function compressor(
  id: string,
  label: string,
  summary: string,
  format: CompressionFormat,
  extension: string,
): Operation {
  return {
    id,
    category: 'compress',
    label,
    summary,
    extension,
    params: [levelParam],
    maxOutput: compressedBound,
    run: async (input, values) => {
      const { compress } = await import('./compression');
      return compress(format, input, integer(values, 'level'));
    },
  };
}

function decompressor(
  id: string,
  label: string,
  summary: string,
  format: CompressionFormat,
): Operation {
  return {
    id,
    category: 'decompress',
    label,
    summary,
    params: [],
    // Enforced while decompressing: the size cannot be known before.
    maxOutput: () => 0,
    run: async (input, _values, signal) => {
      const [sums, { decompress }] = await Promise.all([checksums(), import('./compression')]);
      throwIfAborted(signal);
      return decompress(format, input, MAX_STEP_OUTPUT_BYTES, sums, signal);
    },
  };
}

const compression: Operation[] = [
  compressor('gzip-compress', s.opGzip, s.opGzipSummary, 'gzip', 'gz'),
  compressor('zlib-compress', s.opZlib, s.opZlibSummary, 'zlib', 'zz'),
  compressor('deflate-compress', s.opDeflate, s.opDeflateSummary, 'deflate', 'deflate'),
  decompressor('gzip-decompress', s.opGunzip, s.opGunzipSummary, 'gzip'),
  decompressor('zlib-decompress', s.opUnzlib, s.opUnzlibSummary, 'zlib'),
  decompressor('deflate-decompress', s.opInflate, s.opInflateSummary, 'deflate'),
];

/** Every operation, in the order a picker lists them. */
export const OPERATIONS: readonly Operation[] = [
  ...encoders,
  ...decoders,
  ...hashes,
  ...macs,
  ...derivations,
  ...encryption,
  ...decryption,
  ...compression,
];

const BY_ID = new Map(OPERATIONS.map((operation) => [operation.id, operation]));

/** The operation with this id, or undefined. */
export function getOperation(id: string): Operation | undefined {
  return BY_ID.get(id);
}
