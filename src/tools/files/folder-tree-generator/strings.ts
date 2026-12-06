import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('files/folder-tree-generator', {
  ignore: 'Leave out',
  ignorePlaceholder: 'node_modules, .git, *.log',
  ignoreHelp:
    'Names or patterns, separated by commas or lines. * matches any characters, ** any folders, and a pattern with a / is matched from the top folder.',
  style: 'Lines',
  unicode: 'Box drawing',
  ascii: 'Plain ASCII',
  depth: 'Levels',
  depthHelp: '0 shows every level.',
  dirsFirst: 'Folders first',
  showSizes: 'Show sizes',
  foldersOnly: 'Folders only',

  dropTitle: 'Drop a folder here',
  dropHint: 'Only names and sizes are read; file contents are never opened',
  chooseFolder: 'Choose folder',
  chooseFiles: 'Choose files',
  clear: 'Clear',
  scanning: 'Reading the folder',
  scanned: (count: string) => `${count} files found so far`,
  cancel: 'Cancel',
  resultTitle: 'Tree',
  download: 'Download',
  emptyTitle: 'No folder yet',
  emptyHint: 'Drop a folder, or choose one, to draw its tree.',
  tooManyFiles: (limit: string) =>
    `The folder holds more than ${limit} files, which is more than this tool takes at once. Choose a smaller folder.`,
  unreadable: (count: number) => `Left out because the browser could not read them: ${count}.`,
  counts: (folders: number, files: number) =>
    `${pluralize(folders, 'directory', 'directories')}, ${pluralize(files, 'file')}`,
  ignoredCount: (count: number) =>
    `${pluralize(count, 'item')} left out by your patterns (everything inside an ignored folder counts once).`,
  everythingIgnored: 'Every item in the folder matches a pattern you chose to leave out.',
  nothingDropped: 'The folder is empty.',
});
