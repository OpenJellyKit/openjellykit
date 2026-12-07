/**
 * Byte recipe engine: an ordered list of byte operations (encode, decode,
 * hash, authenticate, derive, encrypt, decrypt, compress, decompress), a
 * versioned JSON form for it, and a runner.
 *
 * Bytes flow between steps; text enters as UTF-8 bytes and leaves through a
 * view (`viewBytes`), so no step ever converts text behind the person's back.
 * See README.md for the API and the limits.
 *
 * Pure re-export barrel: catalog metadata and views live in `./catalog` while
 * operation runners live in `./operations`, so UI bundles that only import
 * catalog symbols tree-shake the runners away.
 */
export {
  CATEGORIES,
  MAX_RECIPE_JSON_CHARS,
  MAX_RETAINED_BYTES,
  MAX_STEP_OUTPUT_BYTES,
  MAX_STEPS,
  OPERATIONS,
  RECIPE_FORMAT,
  RECIPE_VERSION,
  createStep,
  defaultParams,
  getOperation,
  hasSecrets,
  isUtf8,
  messages,
  operationsIn,
  paramApplies,
  paramProblem,
  parseRecipe,
  randomParamHex,
  readStep,
  recipeToJson,
  resultExtension,
  viewBytes,
  withoutSecrets,
  type ByteForm,
  type ByteView,
  type ChoiceParam,
  type IntegerParam,
  type Operation,
  type OperationCategory,
  type ParamSpec,
  type ParamValue,
  type ParamValues,
  type RecipeFailure,
  type RecipeRun,
  type RecipeStep,
  type RunOptions,
  type RunProgress,
  type StepResult,
  type StepStatus,
  type TextParam,
  type ViewedBytes,
} from './catalog';
export { OPERATION_RUNNERS, runOperation, runRecipe, type OperationRunner } from './operations';
