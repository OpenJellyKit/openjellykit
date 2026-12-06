import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('security/crypto-recipe-workbench', {
  // Options
  source: 'Input',
  sourceText: 'Text',
  sourceFile: 'File',
  view: 'Show bytes as',
  viewAuto: 'Text if readable, else hex',
  viewText: 'Text (UTF-8)',
  viewHex: 'Hex',
  viewBase64: 'Base64',

  // Input
  inputTitle: 'Input',
  inputLabel: 'Input text',
  inputPlaceholder: 'Type or paste text. It enters the recipe as UTF-8 bytes.',
  inputHint:
    'Text enters as UTF-8 bytes. If it is hex or Base64 for other bytes, make the first step From hex or From Base64.',
  byteCount: (count: number) => pluralize(count, 'byte'),
  dropTitle: 'Drop a file here, or choose one',
  fileInfo: (name: string, size: string) => `${name}, ${size}`,
  removeFile: 'Remove the file',
  fileUnreadable: 'This file could not be read.',
  loadSample: 'Load the example',
  clearAll: 'Clear the input and the recipe',
  sampleText: '{"user":"ada","role":"admin","expires":"2026-12-31T23:59:59Z"}',

  // Steps
  stepsTitle: 'Recipe',
  pickerLabel: 'Operation',
  pickerOption: (category: string, operation: string) => `${category}: ${operation}`,
  addStep: 'Add step',
  emptyStepsTitle: 'No steps yet',
  emptyStepsText:
    'Choose an operation and add it. Steps run from top to bottom, each on the bytes the step above produced.',
  stepsList: 'Steps of the recipe',
  stepHeading: (step: number, operation: string) => `Step ${step}: ${operation}`,
  useStep: 'Use this step',
  moveUp: (step: number) => `Move step ${step} up`,
  moveDown: (step: number) => `Move step ${step} down`,
  remove: (step: number) => `Remove step ${step}`,
  moved: (operation: string, step: number) => `${operation} is now step ${step}.`,
  removed: (operation: string) => `Removed ${operation}.`,
  added: (operation: string, step: number) => `Added ${operation} as step ${step}.`,
  randomFill: (param: string) => `${param}: fill with random bytes`,
  stepOutput: (size: string, time: string) => `${size} out, in ${time}`,
  milliseconds: (ms: string) => `${ms} ms`,
  stepSkipped: 'Turned off: its input passes through unchanged.',
  stepNotRun: 'Not run: a step above it failed.',
  stepWaiting: 'Waiting for the run to finish.',
  stepOutputLabel: (step: number) => `Output of step ${step}`,
  formText: 'Text',
  formHex: 'Hex',
  formBase64: 'Base64',
  previewCut: (total: string) => `Showing the start of ${total}.`,
  lossy: 'Bytes that are not UTF-8 show as �.',
  tooManySteps: (max: number) => `A recipe has at most ${max} steps.`,

  // Running and the result
  resultTitle: 'Result',
  resultLabel: 'Result',
  runningLabel: 'Running the recipe',
  running: (step: number, total: number) => `Running step ${step} of ${total}…`,
  startingRun: 'Starting…',
  cancel: 'Cancel',
  cancelled: 'Cancelled. Change the input or the recipe, or run it again.',
  runAgain: 'Run again',
  summaryDone: (size: string, steps: number) =>
    `Result: ${size} after ${pluralize(steps, 'step')}.`,
  summaryNoSteps: (size: string) => `No steps yet, so the result is the input: ${size}.`,
  summaryFailed: (step: number) => `The recipe stopped at step ${step}.`,
  failedNote:
    'The outputs of the steps before it are shown in the recipe above. Fix the step, or turn it off, to go on.',
  copyResult: 'Copy',
  copyWhat: 'the result',
  download: 'Download',
  tooLargeToCopy: (limit: string) =>
    `The result is too large to copy (over ${limit} as written here). Download it instead.`,
  resultCut: 'Only the start is shown here. Copy or download for all of it.',
  chooseFileTitle: 'No file yet',
  chooseFileText: 'Choose a file above, or switch the input to text.',

  // Recipe JSON
  jsonTitle: 'Recipe as JSON',
  notSaved:
    'This tool keeps nothing between visits, so it does not save recipes. Copy or download the JSON to keep one, and paste it back here later.',
  copyJson: 'Copy recipe',
  copyJsonWhat: 'the recipe',
  downloadJson: 'Download recipe',
  secretTitle: 'This recipe contains a key or password',
  secretWarning:
    'Keys and passwords typed into the steps are written into the recipe JSON. Anyone who sees that text can open whatever they protect.',
  copyWithSecrets: 'Copy with keys',
  copyWithoutSecrets: 'Copy without keys',
  downloadWithSecrets: 'Download with keys',
  downloadWithoutSecrets: 'Download without keys',
  closeWarning: 'Done',
  pasteLabel: 'Paste a recipe',
  pastePlaceholder: '{ "format": "byte-recipe", "version": 1, "steps": [ … ] }',
  loadJson: 'Load recipe',
  loaded: (steps: number) => `Loaded a recipe of ${pluralize(steps, 'step')}.`,
});
