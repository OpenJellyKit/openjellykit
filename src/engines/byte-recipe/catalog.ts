/**
 * Pure operation catalog, recipe JSON schema and byte views for the
 * byte-recipe engine. Kept free of operation runners and cryptographic
 * libraries so UI pages that only build or display recipes never bundle them.
 */
import { bytesToBase64 } from '@/engines/base64';
import { bytesToHex, randomBytes } from '@/engines/secure-random';
import { ToolError } from '@/lib/errors';
import { formatBytes, formatNumber } from '@/lib/format';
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
};

/** The engine's messages, so a tool's tests can assert the words a person sees. */
export const messages = s;

/** The most bytes one step may produce, decompression included. */
export const MAX_STEP_OUTPUT_BYTES = 64 * 1024 * 1024;
/** The most steps a recipe may have. */
export const MAX_STEPS = 32;
/** The most bytes a run may hold at once: the input plus every step's output. */
export const MAX_RETAINED_BYTES = 256 * 1024 * 1024;
/** The longest recipe JSON that is read. */
export const MAX_RECIPE_JSON_CHARS = 256 * 1024;

export const RECIPE_FORMAT = 'byte-recipe';
export const RECIPE_VERSION = 1;

export type RecipeStep = { op: string; params: ParamValues; enabled: boolean };

export type StepStatus = 'done' | 'skipped' | 'failed' | 'not-run';

export type StepResult = {
  status: StepStatus;
  /** What the step produced; null unless it is done. */
  output: Uint8Array | null;
  /** Whether `output` is valid UTF-8 text. */
  utf8: boolean;
  /** How long the step took, in milliseconds. */
  ms: number;
};

export type RecipeFailure = {
  /** 0-based position of the step in the recipe. */
  step: number;
  op: string;
  /** What went wrong, without the step's name. */
  reason: string;
  /** The whole sentence: the step's number and name, then the reason. */
  message: string;
};

export type RecipeRun = {
  steps: StepResult[];
  /** The bytes after the last step that ran: the result, or what came before a failure. */
  output: Uint8Array;
  utf8: boolean;
  failure: RecipeFailure | null;
};

export type RunProgress = { step: number; total: number; fraction: number };

export type RunOptions = {
  signal?: AbortSignal;
  /** Called before each enabled step and once at the end; awaited, so the page can keep up. */
  onProgress?: (progress: RunProgress) => void | Promise<void>;
  now?: () => number;
};

const KEY_CHARS = 4096;
const PASSWORD_CHARS = 1024;

function text(values: ParamValues, name: string): string {
  const value = values[name];
  return typeof value === 'string' ? value : '';
}

/** A ToolError's message and detail as one sentence pair. */
export function reasonOf(error: ToolError): string {
  return error.detail ? `${error.message} ${error.detail}` : error.message;
}

/** Random key length: the current key's, when it is a valid AES key, else 256 bits. */
function aesKeyBytes(values: ParamValues): number {
  const digits = text(values, 'key').replace(/^0x|[\s:,]/gi, '');
  const bytes = /^[0-9a-f]*$/i.test(digits) ? digits.length / 2 : 0;
  return bytes === 16 || bytes === 24 ? bytes : 32;
}

const same = (inputLength: number) => inputLength + 64;
const digestSize = () => 64;
// Deflate's worst case adds 5 bytes per 16 KiB stored block, plus the headers and trailers.
const compressedBound = (n: number) => n + Math.ceil(n / 16_384) * 5 + 64;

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
// Operation metadata catalog

function digestOp(id: string, label: string, summary: string): Operation {
  return {
    id,
    category: 'hash',
    label,
    summary,
    params: [],
    maxOutput: digestSize,
  };
}

function compressorOp(id: string, label: string, summary: string, extension: string): Operation {
  return {
    id,
    category: 'compress',
    label,
    summary,
    extension,
    params: [levelParam],
    maxOutput: compressedBound,
  };
}

function decompressorOp(id: string, label: string, summary: string): Operation {
  return {
    id,
    category: 'decompress',
    label,
    summary,
    params: [],
    // Enforced while decompressing: the size cannot be known before.
    maxOutput: () => 0,
  };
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
  },
  {
    id: 'hex-decode',
    category: 'decode',
    label: s.opHexDecode,
    summary: s.opHexDecodeSummary,
    params: [],
    maxOutput: same,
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
  },
];

const hashes: Operation[] = [
  digestOp('md5', s.opMd5, s.opMd5Summary),
  digestOp('sha-1', s.opSha1, s.opSha1Summary),
  digestOp('sha-256', s.opSha256, s.opSha256Summary),
  digestOp('sha-384', s.opSha384, s.opSha384Summary),
  digestOp('sha-512', s.opSha512, s.opSha512Summary),
  digestOp('sha3-256', s.opSha3, s.opSha3Summary),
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
  },
  digestOp('blake3', s.opBlake3, s.opBlake3Summary),
  digestOp('crc32', s.opCrc32, s.opCrc32Summary),
];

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
  },
];

const encryption: Operation[] = [
  {
    id: 'aes-gcm-encrypt',
    category: 'encrypt',
    label: s.opGcmEncrypt,
    summary: s.opGcmEncryptSummary,
    extension: 'bin',
    params: [aesKeyParam, nonceParam, aadParam],
    maxOutput: (n) => n + 16,
  },
  {
    id: 'aes-cbc-encrypt',
    category: 'encrypt',
    label: s.opCbcEncrypt,
    summary: s.opCbcEncryptSummary,
    extension: 'bin',
    params: [aesKeyParam, ivParam, paddingParam],
    maxOutput: (n) => n + 16,
  },
  {
    id: 'aes-ctr-encrypt',
    category: 'encrypt',
    label: s.opCtrEncrypt,
    summary: s.opCtrEncryptSummary,
    extension: 'bin',
    params: [aesKeyParam, counterParam],
    maxOutput: same,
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
  },
  {
    id: 'aes-cbc-decrypt',
    category: 'decrypt',
    label: s.opCbcDecrypt,
    summary: s.opCbcDecryptSummary,
    params: [aesKeyParam, { ...ivParam, randomBytes: undefined }, paddingParam],
    maxOutput: same,
  },
  {
    id: 'aes-ctr-decrypt',
    category: 'decrypt',
    label: s.opCtrDecrypt,
    summary: s.opCtrDecryptSummary,
    params: [aesKeyParam, { ...counterParam, randomBytes: undefined }],
    maxOutput: same,
  },
  {
    id: 'envelope-decrypt',
    category: 'decrypt',
    label: s.opEnvelopeDecrypt,
    summary: s.opEnvelopeDecryptSummary,
    params: [passwordParam],
    maxOutput: same,
  },
];

const compression: Operation[] = [
  compressorOp('gzip-compress', s.opGzip, s.opGzipSummary, 'gz'),
  compressorOp('zlib-compress', s.opZlib, s.opZlibSummary, 'zz'),
  compressorOp('deflate-compress', s.opDeflate, s.opDeflateSummary, 'deflate'),
  decompressorOp('gzip-decompress', s.opGunzip, s.opGunzipSummary),
  decompressorOp('zlib-decompress', s.opUnzlib, s.opUnzlibSummary),
  decompressorOp('deflate-decompress', s.opInflate, s.opInflateSummary),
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

/** Every operation in one category, in picker order. */
export function operationsIn(category: string): Operation[] {
  return OPERATIONS.filter((operation) => operation.category === category);
}

// ---------------------------------------------------------------------------
// Hex formatting (shared by hex-encode and viewBytes)

function hexWithSeparator(bytes: Uint8Array, upper: boolean, separator: string): string {
  const plain = bytesToHex(bytes, upper);
  if (separator === '' || bytes.length < 2) return plain;
  const pairs: string[] = new Array<string>(bytes.length);
  for (let index = 0; index < bytes.length; index += 1) {
    pairs[index] = plain.slice(index * 2, index * 2 + 2);
  }
  return pairs.join(separator);
}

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

// ---------------------------------------------------------------------------
// Parameters

/** Every parameter of an operation at its default. */
export function defaultParams(operation: Operation): Record<string, ParamValue> {
  const values: Record<string, ParamValue> = {};
  for (const param of operation.params) values[param.name] = param.default;
  return values;
}

/** A new enabled step for an operation, at its defaults. Throws for an unknown id. */
export function createStep(op: string): RecipeStep {
  const operation = getOperation(op);
  if (!operation) throw new ToolError(s.unknownOp(1, op));
  return { op, params: defaultParams(operation), enabled: true };
}

/** True when the parameter applies with these values (some apply only in one mode). */
export function paramApplies(param: ParamSpec, values: ParamValues): boolean {
  return param.when ? param.when(values) : true;
}

/** Random hex for a parameter that offers it, from crypto.getRandomValues; null when it does not. */
export function randomParamHex(
  operation: Operation,
  name: string,
  values: ParamValues,
): string | null {
  const param = operation.params.find((candidate) => candidate.name === name);
  if (!param || param.kind !== 'text' || param.randomBytes === undefined) return null;
  const count =
    typeof param.randomBytes === 'function' ? param.randomBytes(values) : param.randomBytes;
  return bytesToHex(randomBytes(count));
}

/** True when any step holds a key or password that is not empty. */
export function hasSecrets(steps: readonly RecipeStep[]): boolean {
  return steps.some((step) =>
    (getOperation(step.op)?.params ?? []).some(
      (param) =>
        param.kind === 'text' &&
        param.secret === true &&
        typeof step.params[param.name] === 'string' &&
        step.params[param.name] !== '',
    ),
  );
}

/** The same steps with every key and password emptied. */
export function withoutSecrets(steps: readonly RecipeStep[]): RecipeStep[] {
  return steps.map((step) => {
    const operation = getOperation(step.op);
    if (!operation) return step;
    const params: Record<string, ParamValue> = { ...step.params };
    for (const param of operation.params) {
      if (param.kind === 'text' && param.secret) params[param.name] = '';
    }
    return { ...step, params };
  });
}

/**
 * Why a value an editor holds cannot be used for this parameter, or null when
 * it can. Recipes read from JSON are already checked by `parseRecipe`; this is
 * for values typed into a form, which may be out of range while being edited.
 */
export function paramProblem(param: ParamSpec, value: ParamValue | undefined): string | null {
  if (param.kind === 'choice') {
    return param.options.some((option) => option.value === value)
      ? null
      : s.paramChoice(param.label);
  }
  if (param.kind === 'integer') {
    return typeof value === 'number' &&
      Number.isInteger(value) &&
      value >= param.min &&
      value <= param.max
      ? null
      : s.paramRange(param.label, formatNumber(param.min, 0), formatNumber(param.max, 0));
  }
  if (typeof value !== 'string') return s.paramChoice(param.label);
  return value.length > param.maxLength
    ? s.paramLength(param.label, formatNumber(param.maxLength, 0))
    : null;
}

// ---------------------------------------------------------------------------
// The JSON form

/** The recipe as JSON text: `{ format, version, steps: [{ op, params, enabled? }] }`. */
export function recipeToJson(steps: readonly RecipeStep[]): string {
  return JSON.stringify(
    {
      format: RECIPE_FORMAT,
      version: RECIPE_VERSION,
      steps: steps.map((step) => ({
        op: step.op,
        params: step.params,
        ...(step.enabled ? {} : { enabled: false }),
      })),
    },
    null,
    2,
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readParam(param: ParamSpec, value: unknown, step: number): ParamValue {
  if (param.kind === 'choice') {
    if (typeof value !== 'string' || !param.options.some((option) => option.value === value)) {
      const choices = param.options.map((option) => option.value).join(', ');
      throw new ToolError(s.paramNotChoice(step, param.name, choices));
    }
    return value;
  }
  if (param.kind === 'integer') {
    if (
      typeof value !== 'number' ||
      !Number.isInteger(value) ||
      value < param.min ||
      value > param.max
    ) {
      throw new ToolError(s.paramNotInteger(step, param.name, param.min, param.max));
    }
    return value;
  }
  if (typeof value !== 'string') throw new ToolError(s.paramNotString(step, param.name));
  if (value.length > param.maxLength) {
    throw new ToolError(s.paramTooLong(step, param.name, param.maxLength));
  }
  return value;
}

/** Checks one step read from JSON. `index` is 0-based; messages count from 1. */
export function readStep(raw: unknown, index: number): RecipeStep {
  const number = index + 1;
  if (!isRecord(raw) || typeof raw.op !== 'string') throw new ToolError(s.stepNotObject(number));
  for (const key of Object.keys(raw)) {
    if (key !== 'op' && key !== 'params' && key !== 'enabled') {
      throw new ToolError(s.unknownField(number, key));
    }
  }
  const operation = getOperation(raw.op);
  if (!operation) throw new ToolError(s.unknownOp(number, raw.op.slice(0, 80)));
  if (raw.enabled !== undefined && typeof raw.enabled !== 'boolean') {
    throw new ToolError(s.enabledNotBoolean(number));
  }
  const given = raw.params === undefined ? {} : raw.params;
  if (!isRecord(given)) throw new ToolError(s.paramsNotObject(number));
  for (const key of Object.keys(given)) {
    if (!operation.params.some((param) => param.name === key)) {
      throw new ToolError(s.unknownParam(number, key.slice(0, 80)));
    }
  }
  const params: Record<string, ParamValue> = {};
  for (const param of operation.params) {
    params[param.name] = Object.hasOwn(given, param.name)
      ? readParam(param, given[param.name], number)
      : param.default;
  }
  return { op: operation.id, params, enabled: raw.enabled !== false };
}

/** Reads recipe JSON strictly. Throws a ToolError, written for the person, on anything else. */
export function parseRecipe(json: string): RecipeStep[] {
  if (json.length > MAX_RECIPE_JSON_CHARS) {
    throw new ToolError(s.jsonTooLong(formatBytes(MAX_RECIPE_JSON_CHARS)));
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch (error) {
    throw new ToolError(s.notJson, { detail: error instanceof Error ? error.message : undefined });
  }
  if (!isRecord(parsed) || !Array.isArray(parsed.steps)) throw new ToolError(s.notRecipe);
  for (const key of Object.keys(parsed)) {
    if (key !== 'format' && key !== 'version' && key !== 'steps') {
      throw new ToolError(s.unknownTopField(key.slice(0, 80)));
    }
  }
  if (parsed.format !== RECIPE_FORMAT) throw new ToolError(s.wrongFormat);
  if (parsed.version !== RECIPE_VERSION) {
    throw new ToolError(s.wrongVersion(String(parsed.version).slice(0, 20)));
  }
  const steps: unknown[] = parsed.steps;
  if (steps.length > MAX_STEPS) throw new ToolError(s.tooManySteps(steps.length, MAX_STEPS));
  return steps.map((step, index) => readStep(step, index));
}

// ---------------------------------------------------------------------------
// Views

export type ByteView = 'auto' | 'text' | 'hex' | 'base64';
export type ByteForm = 'text' | 'hex' | 'base64';

export type ViewedBytes = {
  form: ByteForm;
  text: string;
  /** True when only the first `maxBytes` bytes are shown. */
  truncated: boolean;
  /** True when bytes that are not UTF-8 were shown as U+FFFD in a text view. */
  lossy: boolean;
};

// Large inputs are checked in pieces, so no single giant string is built.
const UTF8_PIECE = 1024 * 1024;

/** True when the bytes are valid UTF-8 (the empty sequence is). */
export function isUtf8(bytes: Uint8Array): boolean {
  const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
  try {
    for (let offset = 0; offset < bytes.length; offset += UTF8_PIECE) {
      const end = Math.min(bytes.length, offset + UTF8_PIECE);
      decoder.decode(bytes.subarray(offset, end), { stream: end < bytes.length });
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Bytes written for a person to read. `auto` shows text when the bytes are
 * valid UTF-8 and hex otherwise. With `maxBytes`, only that many bytes are
 * written (the data itself is never cut); a text view never ends in half a
 * character, and a Base64 view stays a true prefix of the whole encoding.
 */
export function viewBytes(
  bytes: Uint8Array,
  view: ByteView,
  options: { maxBytes?: number; utf8?: boolean } = {},
): ViewedBytes {
  const maxBytes = options.maxBytes ?? Number.POSITIVE_INFINITY;
  const utf8 = view === 'auto' || view === 'text' ? (options.utf8 ?? isUtf8(bytes)) : false;
  const form: ByteForm = view === 'auto' ? (utf8 ? 'text' : 'hex') : view;
  const truncated = bytes.length > maxBytes;
  if (form === 'text') {
    const shown = truncated ? bytes.subarray(0, maxBytes) : bytes;
    const decoder = new TextDecoder('utf-8', { ignoreBOM: true });
    return {
      form,
      text: decoder.decode(shown, { stream: truncated }),
      truncated,
      lossy: !utf8,
    };
  }
  if (form === 'base64') {
    const shown = truncated ? bytes.subarray(0, maxBytes - (maxBytes % 3)) : bytes;
    return { form, text: bytesToBase64(shown), truncated, lossy: false };
  }
  const shown = truncated ? bytes.subarray(0, maxBytes) : bytes;
  return { form, text: new TextDecoder().decode(hexBytes(shown)), truncated, lossy: false };
}

/** A file extension for a recipe's result: the last step's, or txt for text. */
export function resultExtension(steps: readonly RecipeStep[], utf8: boolean): string {
  for (let index = steps.length - 1; index >= 0; index -= 1) {
    const step = steps[index];
    if (!step?.enabled) continue;
    const extension = getOperation(step.op)?.extension;
    if (extension) return extension;
    break;
  }
  return utf8 ? 'txt' : 'bin';
}
