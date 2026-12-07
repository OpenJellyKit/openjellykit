import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/password-encryption', {
  noPassword: 'Enter a password.',
  notEncrypted: 'This was not made by this site’s password encryption.',
  notEncryptedDetail: 'Its first bytes are not the header that the encryption tools write.',
  tooShort: 'This is too short to be encrypted data: part of it is missing.',
  unsupportedVersion: (version: number) =>
    `This was written in format version ${version}, which this tool cannot read.`,
  unsupportedKdf: 'This uses a key derivation method this tool does not know.',
  damagedHeader: 'The header of this encrypted data is damaged.',
  wrongPassword: 'The password is wrong, or the encrypted data has been changed.',
  wrongPasswordDetail:
    'Check the password, including capital letters and spaces. Encrypted data cannot be opened without the exact password.',
  damaged: 'Part of the encrypted data has been changed or damaged, so it cannot be trusted.',
  truncated: 'The encrypted data ends too early: part of it is missing.',
  trailing: 'There is extra data after the end of the encrypted content.',
  badMetadata: 'The description stored inside this encrypted data is not readable.',
  tooLarge: 'This is too large to encrypt in one piece.',
  noWebCrypto:
    'This browser does not offer Web Crypto here, so encryption and decryption are unavailable. Open the page over HTTPS in a current browser.',
});
