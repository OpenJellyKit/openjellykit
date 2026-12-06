import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** The words of FileConverterShell. */
export const s = defineStrings('shells/file', {
  action: 'Convert',
  clear: 'Clear',
  filesTitle: (count: number) => `Files (${count})`,
  filesInOrderTitle: (count: number) => `Files, in order (${count})`,
  needMore: (min: number) => `Add at least ${min} files to continue.`,

  // One file in the queue
  itemResult: (size: string, files: number, change: string) =>
    files > 1 ? `→ ${size} in ${files} files` : files === 1 ? `→ ${size} (${change})` : `→ ${size}`,
  showFiles: (count: number) => `Show ${count} files`,
  moveUp: (name: string) => `Move ${name} up`,
  moveDown: (name: string) => `Move ${name} down`,
  remove: (name: string) => `Remove ${name}`,
  progressFor: (name: string) => `Progress for ${name}`,
  working: 'Working…',

  // Saving one file, or one input's files, from its row
  save: 'Save',
  saveNamed: (name: string) => `Save ${name}`,
  saveAsZip: (count: number, name: string) => `Save ${count} files from ${name} as a ZIP`,
  withShortcut: (action: string, keys: string) => `${action} (${keys})`,
  download: (name: string) => `Download ${name}`,
  downloadAsZip: (count: number, name: string) => `Download ${count} files from ${name} as a zip`,
  zipFailed: 'The archive could not be created',

  // The result bar: what was made
  again: (action: string) => `${action} again`,
  workingOn: (at: number, of: number) => `Working on file ${at} of ${of}`,
  filesDone: (count: number) => `${pluralize(count, 'file')} done`,
  partlyDone: (done: number, total: number) => `${done} of ${pluralize(total, 'file')} done`,
  failedCount: (count: number) => `${count} failed`,
  stopped: (done: number, total: number) =>
    `Stopped. ${done} of ${pluralize(total, 'file')} ${done === 1 ? 'is' : 'are'} ready.`,
  notRunYet: (count: number) =>
    count === 1 ? '1 file has not been run yet.' : `${count} files have not been run yet.`,
  madeFrom: (made: number, from: number) =>
    `${pluralize(made, 'file')} made from ${pluralize(from, 'file')}`,
  madeFiles: (count: number, size: string) => `${pluralize(count, 'file')} made, ${size}`,
  sizeFromTo: (before: string, after: string) => `${before} → ${after}`,
  // A percentage is only given when each file came out in its own format.
  sizeChanged: (before: string, after: string, percent: number) =>
    percent === 0
      ? `${before} → ${after}, about the same size`
      : `${before} → ${after}, ${Math.abs(percent)}% ${percent < 0 ? 'smaller' : 'larger'}`,

  // Announced to screen readers
  announceStart: (count: number) => `Working on ${pluralize(count, 'file')}`,
  announceWorking: 'Working',
  announceCancelled: 'Cancelled',
  announceFinished: (done: number, failed: number) =>
    failed > 0
      ? `Finished: ${pluralize(done, 'file')} done, ${failed} failed`
      : `Finished: ${pluralize(done, 'file')} done`,
  announceResult: 'Finished. The result is ready to download.',
});
