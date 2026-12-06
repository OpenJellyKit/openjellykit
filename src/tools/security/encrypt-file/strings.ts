import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('security/encrypt-file', {
  direction: 'Direction',
  encrypt: 'Encrypt',
  decrypt: 'Decrypt',
  password: 'Password',
  passwordPlaceholder: 'The password that locks the files',
  passwordHelp:
    'Shown as you type so you can check it. Without it the files cannot be opened again by anyone.',
  action: 'Encrypt or decrypt',
  dropTitle: 'Drop files to encrypt or decrypt',
  dropHint: 'Any type. Encrypted files end in .enc.',
  zipName: 'files.zip',
  derivingKey: 'Preparing the key',
  progress: (percent: number) => `${percent}%`,
  decryptedName: 'decrypted',
  decryptedText: 'decrypted.txt',
});
