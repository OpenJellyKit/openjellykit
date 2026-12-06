import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('code/chmod-calculator', {
  formTitle: 'Permissions',
  resultTitle: 'Notation',
  ownerRead: 'Owner: read',
  ownerWrite: 'Owner: write',
  ownerExecute: 'Owner: execute',
  groupRead: 'Group: read',
  groupWrite: 'Group: write',
  groupExecute: 'Group: execute',
  otherRead: 'Others: read',
  otherWrite: 'Others: write',
  otherExecute: 'Others: execute',
  setuid: 'Set user ID (setuid)',
  setgid: 'Set group ID (setgid)',
  sticky: 'Sticky bit',
  stickyHelp: 'On a directory, only the owner of a file can delete or rename it.',
  umask: 'Umask',
  umaskHelp: 'The mask your shell applies to new files and directories.',
  setFrom: 'Set from octal or symbolic',
  setFromHelp: 'For example 644, 4755, -rwxr-x---, or a chmod expression such as u+x,go-w.',
  setFromPlaceholder: '755',
  apply: 'Apply',

  notAMode: (text: string) =>
    `“${text}” is not a mode. Use octal such as 755, a listing such as rwxr-xr-x, or an expression such as u+x.`,
  notAUmask: (text: string) =>
    `“${text}” is not a umask. Use one to four octal digits, such as 022.`,
  emptyMode: 'Type a mode first.',

  summary: (octal: string, symbolic: string) => `${octal} is ${symbolic}`,
  octal: 'Octal',
  symbolic: 'Symbolic',
  commands: 'Commands',
  numericCommand: 'chmod, numeric',
  symbolicCommand: 'chmod, symbolic',
  listing: 'As ls -l shows a file',
  breakdown: 'Breakdown',
  who: 'Who',
  read: 'Read',
  write: 'Write',
  execute: 'Execute',
  owner: 'Owner',
  group: 'Group',
  others: 'Others',
  yes: 'Yes',
  no: 'No',
  withUmask: (umask: string) => `With umask ${umask}`,
  newFiles: 'New files',
  newDirectories: 'New directories',
  umaskForThis: 'Umask that gives this mode to new directories',
  worldWritable: 'Anyone on the system can change this file. That is rarely what you want.',
  setuidNote:
    'setuid and setgid on a program run it with the owner’s or group’s rights. Grant them only to programs you trust.',
  capitalNote:
    'A capital S or T in the listing means the special bit is set but the matching execute bit is not, so it has no effect on most systems.',
});
