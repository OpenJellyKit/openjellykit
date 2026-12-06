import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('files/batch-file-rename', {
  // Options
  find: 'Find',
  findPlaceholder: 'Text to look for',
  replace: 'Replace with',
  replacePlaceholder: 'Leave empty to remove it',
  useRegex: 'Regular expression',
  useRegexHelp: 'Use $1, $2… in the replacement for captured groups.',
  matchCase: 'Match case',
  prefix: 'Prefix',
  suffix: 'Suffix (before the extension)',
  letterCase: 'Letter case',
  caseKeep: 'Keep',
  caseLower: 'lowercase',
  caseUpper: 'UPPERCASE',
  numbering: 'Numbering',
  numberNone: 'None',
  numberBefore: 'Before the name',
  numberAfter: 'After the name',
  numberReplace: 'Instead of the name',
  start: 'Start at',
  digits: 'Digits',
  separator: 'Separator',
  order: 'Number in order of',
  orderAdded: 'As added',
  orderName: 'Name',
  orderModified: 'Date modified',
  date: 'Date',
  dateNone: 'None',
  dateBefore: 'Before the name',
  dateAfter: 'After the name',
  dateSource: 'Which date',
  dateModified: 'Each file’s last modified date',
  dateToday: 'Today',
  dateFormat: 'Date format',
  extension: 'Extension',
  extensionKeep: 'Keep as is',
  extensionLower: 'lowercase',
  extensionUpper: 'UPPERCASE',

  // Layout
  dropTitle: 'Drop the files to rename',
  dropHint: 'Or choose them. Nothing is uploaded; the files stay on this device.',
  chooseFolder: 'Rename in a folder…',
  folderUnsupported:
    'Renaming files where they are needs a browser that can open a folder for writing (Chrome or Edge on a computer). In this browser, the renamed files are saved as a ZIP.',
  loadSample: 'Load sample files',
  clear: 'Clear',
  options: 'Rename rules',
  previewTitle: 'Preview',
  emptyTitle: 'No files yet',
  emptyText:
    'Add files, or choose a folder, to see each new name next to the old one before anything is saved.',
  colNumber: '#',
  colFrom: 'Current name',
  colTo: 'New name',
  colStatus: 'Status',
  statusSame: 'Unchanged',
  statusRenamed: 'Renamed',
  statusDuplicate: 'Same name as another file',
  downloadZip: 'Download renamed files (.zip)',
  zipName: 'renamed-files.zip',
  renameInFolder: (count: number) => `Rename ${pluralize(count, 'file')} in the folder`,
  zipping: 'Packing the ZIP…',
  renaming: (done: number, total: number) => `Renamed ${done} of ${total}…`,
  cancel: 'Cancel',
  folderFrom: (name: string) => `Files from the folder “${name}”.`,
  summary: (changed: number, total: number) =>
    `${changed} of ${pluralize(total, 'name')} will change.`,
  problems: (count: number) =>
    `${pluralize(count, 'name')} ${count === 1 ? 'needs' : 'need'} fixing before anything can be saved.`,
  shownOf: (shown: number, total: number) => `Showing the first ${shown} of ${total} files.`,
  renamedDone: (count: number) => `Renamed ${pluralize(count, 'file')} in the folder.`,
  nothingToRename: 'No name changes, so there is nothing to rename.',

  // Problems with a new name
  problemEmpty: 'The new name is empty.',
  problemCharacters: (characters: string) =>
    `Contains characters not allowed in file names: ${characters}`,
  problemReserved: (name: string) => `“${name}” is reserved on Windows.`,
  problemTrailing: 'Ends with a dot or a space, which Windows does not allow.',
  problemTooLong: 'Longer than 255 bytes, the limit on most file systems.',
  problemDotName: 'A name cannot be “.” or “..”.',

  // Errors
  badRegex: 'That regular expression is not valid.',
  regexTooSlow: 'That regular expression took too long to run on these names.',
  regexTooSlowDetail:
    'Nested or overlapping repeats such as (a+)+ can take forever. Simplify the pattern.',
  fixProblems: 'Some new names need fixing first. Look for the marked rows in the preview.',
  folderTooBig: (limit: string) => `This folder holds more than ${limit} files.`,
  cannotMove:
    'This browser can open the folder but cannot rename files in it. Download the renamed files as a ZIP instead.',
  renameFailed: (name: string, done: number) =>
    `Could not rename “${name}”. ${pluralize(done, 'file')} had already been renamed.`,
  renameFailedDetail:
    'Another program may be using the file, or permission was withdrawn. Files given a temporary name start with “.rename-”.',
  permissionDenied: 'Permission to change the folder was not given.',
  tooLargeToZip: (size: string, limit: string) =>
    `These files add up to ${size}, more than the ${limit} that can be packed into a ZIP here.`,

  // Sample
  sampleFiles:
    'meeting notes 3.txt|Meeting Notes 10.txt|draft_final_v2.md|TODO.TXT|budget 2025.csv',
  sampleContent: (name: string) =>
    `Sample file “${name}”, made in the browser to try the renamer.\n`,
});
