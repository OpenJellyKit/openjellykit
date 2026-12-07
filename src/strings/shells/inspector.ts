import { defineStrings } from '@/lib/strings';

/** The words of InspectorShell. */
export const s = defineStrings('shells/inspector', {
  resultTitle: 'Readout',
  inputLabel: 'Input',
  inputPlaceholder: 'Type or paste here',
  loadSample: 'Load sample input',
  sample: 'Sample',
  paste: 'Paste from clipboard',
  pasteWord: 'Paste',
  clearWord: 'Clear',
  // The result bar under the readout. Its name tells it apart from the pane above it.
  resultBar: 'Save, copy or share',
  reportReady: 'Report ready',
  headline: (label: string, value: string) => `${label}: ${value}`,
  copyReport: 'Copy report',
  save: 'Save',
  copy: 'Copy',
  pasteBlocked: 'Paste with your keyboard: the browser blocked clipboard access',
  clear: 'Clear input',
  removeFile: (name: string) => `Remove ${name}`,
  orChooseFile: 'Or choose a file',
  optionsTitle: 'Options',
  progress: 'Progress',
  working: 'Working…',
  emptyTitle: 'Nothing to inspect yet',
  emptyHint: 'Results appear here as soon as you provide some input.',
  outputLoadFailed: 'The results view could not be loaded.',
  outputLoadFailedDetail: 'Check your connection, then try again.',
  tryAgain: 'Try again',
});
