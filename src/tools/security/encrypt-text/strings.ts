import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('security/encrypt-text', {
  direction: 'Direction',
  encrypt: 'Encrypt',
  decrypt: 'Decrypt',
  password: 'Password',
  passwordPlaceholder: 'The password that locks the text',
  passwordHelp:
    'Shown as you type so you can check it. Nobody, including this site, can recover the text without it.',
  message: 'Message',
  messagePlaceholder: 'Type or paste the text to encrypt, or encrypted text to decrypt',
  result: 'Result',
  sample:
    'The spare key is in the blue flowerpot by the back door.\nWi-Fi: Larkspur-5G / thistle-harbor-81\nSee you Saturday at 10:30. ☕',
  notCiphertext: 'This is not text encrypted with this tool.',
  notCiphertextDetail:
    'Encrypted text is a single block of letters, digits, + and /. To lock this text instead, choose Encrypt.',
  holdsAFile: (name: string) =>
    `This holds an encrypted file (“${name}”), not text. Open it with the file decryption tool.`,
  notUtf8: 'The decrypted content is not readable text.',
  tooLong: (limit: string) =>
    `Text to encrypt can be up to ${limit}. For more, save it as a file and encrypt the file.`,
  encrypted: (size: string) =>
    `Encrypted with AES-256-GCM: ${size} of Base64. Share it any way you like, and the password separately.`,
  decrypted: 'Decrypted and verified: the text has not been changed since it was encrypted.',
});
