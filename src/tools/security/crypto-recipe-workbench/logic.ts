/*
 * What the workbench adds to the byte-recipe engine: editing a list of steps
 * (each with a stable key for the page), the example, the previews and the
 * names of what it saves. The operations, the JSON form and the runner are the
 * engine's.
 */
import {
  CATEGORIES,
  MAX_STEPS,
  OPERATIONS,
  createStep,
  getOperation,
  parseRecipe,
  randomParamHex,
  recipeToJson,
  resultExtension,
  viewBytes,
  withoutSecrets,
  type ByteView,
  type Operation,
  type ParamValue,
  type RecipeRun,
  type RecipeStep,
  type ViewedBytes,
} from '@/engines/byte-recipe';
import { ToolError } from '@/lib/errors';
import { baseName } from '@/lib/files';
import { formatBytes } from '@/lib/format';
import { s } from './strings';

/** A step as the editor holds it: the recipe step plus a key that survives moves. */
export type EditorStep = RecipeStep & { key: number };

/** Bytes of each step's output shown in its card. */
export const STEP_PREVIEW_BYTES = 192;
/** Bytes of the result shown on the page; copy and download take all of it. */
export const RESULT_PREVIEW_BYTES = 64 * 1024;
/** The longest result offered for copying, as written in the chosen view. */
export const MAX_COPY_CHARS = 16 * 1024 * 1024;

/** The operations as picker choices, grouped by category in the engine's order. */
export function pickerOptions(): { value: string; label: string }[] {
  const options: { value: string; label: string }[] = [];
  for (const category of CATEGORIES) {
    for (const operation of OPERATIONS) {
      if (operation.category === category.id) {
        options.push({
          value: operation.id,
          label: s.pickerOption(category.label, operation.label),
        });
      }
    }
  }
  return options;
}

export function addStep(steps: readonly EditorStep[], op: string, key: number): EditorStep[] {
  if (steps.length >= MAX_STEPS) throw new ToolError(s.tooManySteps(MAX_STEPS));
  return [...steps, { ...createStep(op), key }];
}

/** Moves a step by `delta` places; a move past either end leaves the list as it is. */
export function moveStep(steps: readonly EditorStep[], index: number, delta: number): EditorStep[] {
  const target = index + delta;
  const moving = steps[index];
  if (!moving || target < 0 || target >= steps.length) return [...steps];
  const next = steps.filter((_, position) => position !== index);
  next.splice(target, 0, moving);
  return next;
}

export function removeStep(steps: readonly EditorStep[], index: number): EditorStep[] {
  return steps.filter((_, position) => position !== index);
}

export function setEnabled(
  steps: readonly EditorStep[],
  index: number,
  enabled: boolean,
): EditorStep[] {
  return steps.map((step, position) => (position === index ? { ...step, enabled } : step));
}

export function setParam(
  steps: readonly EditorStep[],
  index: number,
  name: string,
  value: ParamValue,
): EditorStep[] {
  return steps.map((step, position) =>
    position === index ? { ...step, params: { ...step.params, [name]: value } } : step,
  );
}

/** The steps without the editor's keys, as the engine and the JSON take them. */
export function toRecipe(steps: readonly EditorStep[]): RecipeStep[] {
  return steps.map(({ op, params, enabled }) => ({ op, params, enabled }));
}

/** Reads pasted recipe JSON into editor steps keyed from `firstKey`. Throws like `parseRecipe`. */
export function loadRecipe(json: string, firstKey: number): EditorStep[] {
  return parseRecipe(json).map((step, index) => ({ ...step, key: firstKey + index }));
}

export function recipeJson(steps: readonly EditorStep[], keepSecrets: boolean): string {
  const recipe = toRecipe(steps);
  return recipeToJson(keepSecrets ? recipe : withoutSecrets(recipe));
}

type RandomHex = (
  operation: Operation,
  name: string,
  values: RecipeStep['params'],
) => string | null;

/**
 * The example: compress a short JSON document, seal it with AES-GCM under a
 * fresh random key and nonce, and write the result as URL-safe Base64.
 */
export function sampleSteps(firstKey: number, random: RandomHex = randomParamHex): EditorStep[] {
  const gzip = createStep('gzip-compress');
  const gcm = createStep('aes-gcm-encrypt');
  const base64 = createStep('base64-encode');
  const operation = getOperation('aes-gcm-encrypt');
  if (operation) {
    gcm.params = {
      ...gcm.params,
      key: random(operation, 'key', gcm.params) ?? '',
      nonce: random(operation, 'nonce', gcm.params) ?? '',
    };
  }
  base64.params = { ...base64.params, alphabet: 'url' };
  return [gzip, gcm, base64].map((step, index) => ({ ...step, key: firstKey + index }));
}

/** A step's output as its card shows it. */
export function stepPreview(bytes: Uint8Array, view: ByteView, utf8: boolean): ViewedBytes {
  return viewBytes(bytes, view, { maxBytes: STEP_PREVIEW_BYTES, utf8 });
}

/** The result as the page shows it. */
export function resultPreview(bytes: Uint8Array, view: ByteView, utf8: boolean): ViewedBytes {
  return viewBytes(bytes, view, { maxBytes: RESULT_PREVIEW_BYTES, utf8 });
}

/** How many characters the whole result takes in a view, without writing it out. */
export function writtenLength(bytes: Uint8Array, view: ByteView, utf8: boolean): number {
  const form = view === 'auto' ? (utf8 ? 'text' : 'hex') : view;
  if (form === 'hex') return bytes.length * 2;
  if (form === 'base64') return Math.ceil(bytes.length / 3) * 4;
  return bytes.length;
}

export function canCopy(bytes: Uint8Array, view: ByteView, utf8: boolean): boolean {
  return writtenLength(bytes, view, utf8) <= MAX_COPY_CHARS;
}

/** The whole result as text, for copying. Throws a ToolError when it is too large to copy. */
export function copyableResult(bytes: Uint8Array, view: ByteView, utf8: boolean): string {
  if (!canCopy(bytes, view, utf8)) {
    throw new ToolError(s.tooLargeToCopy(formatBytes(MAX_COPY_CHARS)));
  }
  return viewBytes(bytes, view, { utf8 }).text;
}

/** A name for the downloaded result: the input file's name, or "result", with a fitting extension. */
export function resultFileName(
  inputName: string | null,
  steps: readonly RecipeStep[],
  utf8: boolean,
): string {
  const stem = inputName ? baseName(inputName) || 'result' : 'result';
  return `${stem}.${resultExtension(steps, utf8)}`;
}

export type RunSummary = { tone: 'ok' | 'danger' | 'neutral'; text: string };

/** One sentence for the result's live region. */
export function summarize(run: RecipeRun, steps: readonly RecipeStep[]): RunSummary {
  if (run.failure) return { tone: 'danger', text: s.summaryFailed(run.failure.step + 1) };
  const ran = run.steps.filter((result) => result.status === 'done').length;
  if (steps.length === 0 || ran === 0) {
    return { tone: 'neutral', text: s.summaryNoSteps(s.byteCount(run.output.length)) };
  }
  return { tone: 'ok', text: s.summaryDone(s.byteCount(run.output.length), ran) };
}
