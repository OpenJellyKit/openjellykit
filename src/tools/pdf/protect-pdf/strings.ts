import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('pdf/protect-pdf', {
  // Options
  mode: 'What to do',
  modeProtect: 'Add a password',
  modeUnlock: 'Remove the password',
  modeChange: 'Change the password',
  modeRestrict: 'Restrict without a password',
  limit: 'Also restrict printing, copying and changes',
  limitHelp: 'Restrictions need a separate owner password.',
  keepPermissions: 'Keep the current permissions',
  keepPermissionsHelp: 'Switch off to choose new ones.',
  printing: 'Printing',
  printFull: 'Allowed',
  printLow: 'Low resolution only',
  printNone: 'Not allowed',
  changing: 'Changes',
  changeAll: 'Any change',
  changeComments: 'Comments, filling in forms and signing',
  changeForms: 'Filling in forms and signing',
  changeAssembly: 'Inserting, deleting and rotating pages',
  changeNone: 'None',
  copying: 'Allow copying text and images',

  // File
  dropTitle: 'Drop a PDF here',
  dropHint: 'One file at a time. It stays on this device.',
  emptyTitle: 'Add a PDF to begin',
  emptyText:
    'This tool reads whether the file already has a password or restrictions, then adds, removes or changes them.',
  loadingEngine: 'Reading the file. The PDF engine (about 1.4 MB) loads on first use.',
  fileTitle: 'This file',
  remove: 'Choose another file',

  // State of the file
  stateLabel: 'Protection',
  stateNone: 'None: it opens without a password and nothing is restricted.',
  stateOpenPassword: 'It needs a password to open.',
  statePermissionsOnly: 'It opens without a password, but it has restrictions.',
  stateEncryptedOpen: 'It is encrypted, but opens without a password and restricts nothing.',
  cipherLabel: 'Encryption',
  cipherAes256: 'AES-256',
  cipherAes128: 'AES-128',
  cipherRc4: 'RC4 (old and weak)',
  cipherUnknown: 'Not recognised',
  printingLabel: 'Printing',
  changingLabel: 'Changes allowed',
  changeCustom: 'A mix that matches none of the usual levels',
  copyingLabel: 'Copying text and images',
  allowed: 'Allowed',
  notAllowed: 'Not allowed',
  repaired:
    'The engine had to repair this file to read it. Check the result before you rely on it.',

  // Mode does not fit the file
  alreadyHasPassword: 'This PDF already has a password.',
  alreadyHasPasswordDetail:
    'Choose “Change the password” to replace it, or “Remove the password” to take it off.',
  alreadyRestricted: 'This PDF already has restrictions.',
  alreadyRestrictedDetail:
    'Choose “Change the password” to add an open password and keep or change them, or “Remove the password” to clear them.',
  notProtected: 'This PDF has no password or restrictions to remove.',
  notProtectedDetail: 'It already opens for anyone, with nothing held back.',
  noPasswordYet: 'This PDF has no password to change.',
  noPasswordYetDetail: 'Choose “Add a password” to give it one.',
  restrictHasPassword: 'This PDF needs a password to open.',
  restrictHasPasswordDetail:
    'Restricting without a password would take its open password away. Choose “Change the password” to change its restrictions and keep a password.',

  // Passwords
  currentPassword: 'Current password',
  password: 'Password',
  currentPasswordHint: 'Its open password, or its owner password.',
  enterCurrentPassword: 'Enter the file’s current password.',
  openWithPassword: 'Open with this password',
  newPassword: 'New open password',
  openPassword: 'Open password',
  confirmPassword: 'Type it again',
  ownerPassword: 'Owner password',
  ownerPasswordHint: 'Lifts the restrictions. Keep it different from the open password.',
  confirmOwnerPassword: 'Type the owner password again',
  showPasswords: 'Show passwords',
  strengthWeak: (characters: number) =>
    `Weak: ${pluralize(characters, 'character')}. Use 12 or more, or several unrelated words.`,
  strengthFair: (characters: number) =>
    `Fair: ${pluralize(characters, 'character')}. 12 or more is much harder to guess.`,
  strengthStrong: (characters: number) => `Strong: ${pluralize(characters, 'character')}.`,
  strengthNote:
    'Judged on length only; a common phrase or a reused password is weaker than it looks.',
  forgetWarning:
    'If this password is forgotten, the file cannot be opened. Neither this site nor anyone else can recover it: keep it somewhere safe, or keep an unprotected copy.',
  permissionsOnlyUnlock:
    'This PDF opens without a password, so its restrictions can be cleared without one: any program that can show the file already holds the key to decrypt it. That is why such restrictions are a request, not a lock.',
  unlockNoCracking:
    'This removes a password you know. It does not guess, crack or bypass an open password.',
  advisoryNote:
    'Restrictions are honoured by most PDF readers, but they are a request, not a lock: software that chooses to ignore them can. They deter casual printing and copying. To keep the content private, add an open password.',
  screenReaders:
    'Screen readers can always read the text: PDF 2.0 does not allow that to be blocked.',

  // Running
  runProtect: 'Add password',
  runUnlock: 'Remove password',
  runChange: 'Change password',
  runRestrict: 'Apply restrictions',
  cancel: 'Cancel',
  checkingPassword: 'Checking the current password',
  writing: (percent: number) => `Writing the new file: ${percent}%`,
  verifying: 'Opening the new file again to check it',
  fixProblems: 'Some passwords need attention; see the messages above.',

  // Results
  doneProtected: (name: string) => `${name} is ready. It needs the new password to open.`,
  doneUnlocked: (name: string) =>
    `${name} is ready. It opens without a password and has no restrictions.`,
  doneChanged: (name: string) =>
    `${name} is ready. It opens with the new password, and the old one no longer opens it unless you chose it again.`,
  oldStillOpens: 'The old password still opened the new file, so it is not offered for download.',
  doneRestricted: (name: string) =>
    `${name} is ready. It opens without a password, with the restrictions you chose.`,
  doneChecked: 'Checked: the new file was opened again and is protected as asked.',
  doneCheckedUnlocked: 'Checked: the new file was opened again and is no longer encrypted.',
  download: 'Download',
  passwordsCleared: 'The passwords you typed have been cleared from this page.',
});
