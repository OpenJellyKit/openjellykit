import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** The words of the result bar in src/ui/ResultBar.tsx. */
export const s = defineStrings('ui/result', {
  title: 'Result',

  // Save
  save: 'Save',
  saveNamed: (name: string, size: string) => (size ? `Save ${name}, ${size}` : `Save ${name}`),
  saveZip: 'Save all as ZIP',
  saveZipNamed: (name: string, contents: string) => `Save all as ZIP: ${name}, ${contents}`,
  zipContents: (count: number, size: string) => `${pluralize(count, 'file')}, ${size}`,
  moreSaving: 'More ways to save',
  saveEach: 'Save each file',
  saveAs: 'Save as…',
  saveFailed: 'That could not be saved',
  zipFailed: 'The ZIP could not be made',
  withShortcut: (action: string, keys: string) => `${action} (${keys})`,

  // Save or share: the one button on an iPhone or iPad, where a download opens over the tool
  saveOrShare: 'Save or share',
  saveOrShareNamed: (name: string, size: string) =>
    size ? `Save or share ${name}, ${size}` : `Save or share ${name}`,
  saveOrShareZipNamed: (name: string, contents: string) =>
    `Save or share all as one ZIP: ${name}, ${contents}`,
  saveOrShareFilesNamed: (count: number) => `Save or share ${pluralize(count, 'file')}`,
  downloadInstead: 'Download instead',
  saveOrShareNoteFile:
    'Save or share opens your device’s own share sheet, where you can save the file or send it to an app. It goes from this device straight to what you pick. This site never receives it.',
  saveOrShareNoteFiles:
    'Save or share opens your device’s own share sheet, where you can save the files or send them to an app. They go from this device straight to what you pick. This site never receives them.',
  zipReadyAgain: 'The ZIP is ready. Press Save or share again.',
  preparing: 'Preparing…',

  // Print
  print: 'Print',

  // Copy
  copy: 'Copy',
  copyImage: 'Copy image',
  copySummary: 'Copy summary',
  imageCopied: 'Image copied to clipboard',

  // Share
  share: 'Share',
  shareNamed: (name: string) => `Share ${name}`,
  shareZipNamed: (name: string, count: number) =>
    `Share ${pluralize(count, 'file')} as one ZIP, ${name}`,
  shareFilesNamed: (count: number) => `Share ${pluralize(count, 'file')}`,
  shareText: 'Share this text',
  shareNoteFile:
    'Share opens your device’s own share sheet. The file goes from this device straight to the app you pick. This site never receives it.',
  shareNoteFiles:
    'Share opens your device’s own share sheet. The files go from this device straight to the app you pick. This site never receives them.',
  shareNoteText:
    'Share opens your device’s own share sheet. The text goes from this device straight to the app you pick. This site never receives it.',
  hideNote: 'Hide this note',
  shareFailed: 'Sharing did not start. Use Save instead.',
  zipReady: 'The ZIP is ready. Press Share again to send it.',

  // The name
  download: (name: string) => `Download ${name}`,
  rename: (name: string) => `Rename ${name}`,
  fileName: 'File name',
  renameDone: 'Done',
  dragOut: 'Drag to your desktop or into another app',

  // States
  cancel: 'Cancel',
  working: 'Working…',
  progress: 'Progress',
  tryAgain: 'Try again',
  runAgain: 'Run again',
  staleNote: 'Made with your earlier settings.',
  showProblem: 'Show the problem',

  // Next tools
  next: 'Next',
  sendTo: (action: string, name: string, tool: string) =>
    name ? `${action}: send ${name} to ${tool}` : `${action}: send this result to ${tool}`,
});
