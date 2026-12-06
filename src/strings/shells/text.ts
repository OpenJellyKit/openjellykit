import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** The words of TextTransformShell. */
export const s = defineStrings('shells/text', {
  inputLabel: 'Input',
  outputLabel: 'Output',
  inputPlaceholder: 'Type or paste here, or drop a file',
  outputPlaceholder: 'The result appears here',
  loadSample: 'Load sample input',
  // The same actions in a word, shown beside their icons where the screen is wide.
  sample: 'Sample',
  pasteWord: 'Paste',
  openWord: 'Open',
  clearWord: 'Clear',
  paste: 'Paste from clipboard',
  pasteBlocked: 'Paste with your keyboard: the browser blocked clipboard access',
  openFile: 'Open a file',
  clear: 'Clear input',
  swap: 'Use output as input and reverse',
  copyNamed: (label: string) => `Copy ${label.toLowerCase()}`,
  // The result bar under the output. Its name tells it apart from the output pane.
  resultBar: 'Save, copy or share',
  done: 'Done',
  save: 'Save',
  copy: 'Copy',
  working: 'Working…',
  chars: (count: number) => pluralize(count, 'char'),
  lines: (count: number) => pluralize(count, 'line'),
  fileUnreadable: (name: string) =>
    `${name} could not be read. If it is kept in a cloud folder, make sure it has been downloaded to this device.`,
});
