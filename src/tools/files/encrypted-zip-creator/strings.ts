import { defineStrings } from '@/lib/strings';

export const s = defineStrings('files/encrypted-zip-creator', {
  password: 'Password',
  passwordPlaceholder: 'At least 8 characters; a few unrelated words is best',
  passwordHelp:
    'Kept only in this page while it is open. Anyone with the password can open the archive.',
  archiveName: 'Archive name',
  archivePlaceholder: 'protected',
  hideNames: 'Hide file names',
  hideNamesHelp:
    'Packs the files into an inner zip first, so the archive shows only one entry until it is opened.',
  compression: 'Compression',
  compressionNormal: 'Normal',
  compressionStore: 'None (faster)',
  action: 'Create encrypted ZIP',
  dropTitle: 'Drop the files to protect',
  dropHint: 'Files are encrypted on this device. Nothing is uploaded.',

  passwordMissing: 'Enter a password first.',
  passwordTooShort: (minimum: number) =>
    `Use a password of at least ${minimum} characters. A short one can be guessed quickly.`,
  noWebCrypto:
    'This browser does not offer the Web Crypto functions needed to encrypt. Open the page in an up-to-date browser over https.',
  progressFile: (name: string) => `Encrypting ${name}`,
  progressInner: 'Packing the file names away',
  progressOuter: 'Encrypting the inner archive',
  failed: 'The archive could not be created.',
  failedDetail:
    'The browser may have run out of memory. Try fewer or smaller files, or close other tabs.',
});
