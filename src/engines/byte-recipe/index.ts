/**
 * Byte recipe engine: an ordered list of byte operations (encode, decode,
 * hash, authenticate, derive, encrypt, decrypt, compress, decompress), a
 * versioned JSON form for it, and a runner.
 *
 * Bytes flow between steps; text enters as UTF-8 bytes and leaves through a
 * view (`viewBytes`), so no step ever converts text behind the person's back.
 * See README.md for the API and the limits.
 */
import { bytesToBase64 } from '@/engines/base64';
import { bytesToHex, randomBytes } from '@/engines/secure-random';
import { ToolError, isAbortError, throwIfAborted } from '@/lib/errors';
import { formatBytes, formatNumber } from '@/lib/format';
import {
  MAX_STEP_OUTPUT_BYTES,
  OPERATIONS,
  getOperation,
  hexBytes,
  reasonOf,
  type Operation,
  type ParamSpec,
  type ParamValue,
  type ParamValues,
} from './operations';
import { s } from './strings';

export {
  CATEGORIES,
  MAX_STEP_OUTPUT_BYTES,
  OPERATIONS,
  getOperation,
  type ChoiceParam,
  type IntegerParam,
  type Operation,
  type OperationCategory,
  type ParamSpec,
  type ParamValue,
  type ParamValues,
  type TextParam,
} from './operations';

/** The engine's messages, so a tool's tests can assert the words a person sees. */
export const messages = s;

/** The most steps a recipe may have. */
export const MAX_STEPS = 32;
/** The most bytes a run may hold at once: the input plus every step's output. */
export const MAX_RETAINED_BYTES = 256 * 1024 * 1024;
/** The longest recipe JSON that is read. */
export const MAX_RECIPE_JSON_CHARS = 256 * 1024;

export const RECIPE_FORMAT = 'byte-recipe';
export const RECIPE_VERSION = 1;

export type RecipeStep = { op: string; params: ParamValues; enabled: boolean };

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
// Running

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

/** Runs one operation. Its ToolError comes back naming the operation. */
export async function runOperation(
  operation: Operation,
  input: Uint8Array,
  params: ParamValues,
  signal?: AbortSignal,
): Promise<Uint8Array> {
  try {
    return await operation.run(input, params, signal);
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
    const started = now();
    try {
      if (!operation) throw new ToolError(s.unknownOp(index + 1, step.op));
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
      const output = await operation.run(current, params, signal);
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

/** Every operation in one category, in picker order. */
export function operationsIn(category: string): Operation[] {
  return OPERATIONS.filter((operation) => operation.category === category);
}
