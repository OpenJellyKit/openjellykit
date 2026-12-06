import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/pdf-security', {
  enterPassword: 'Enter a password.',
  confirmPassword: 'Type the password again to confirm it.',
  confirmMismatch: 'The two passwords are not the same.',
  enterOwnerPassword: 'Enter an owner password.',
  ownerNeededDetail:
    'Restrictions need an owner password; without one, anyone could switch them off.',
  ownerSameAsOpen: 'Use an owner password that differs from the open password.',
  ownerSameAsOpenDetail:
    'With the same password, anyone who can open the file could also lift its restrictions.',
  tooLong: (bytes: number) =>
    `Too long: a PDF password holds at most 127 bytes, and this one is ${bytes}.`,
  hasNul: 'This password contains a character a PDF password cannot hold.',
  nothingRestricted: 'Choose at least one thing to restrict.',
  nothingRestrictedDetail: 'Every permission is still allowed, so there is nothing to protect.',
  checkFailed: 'The new file did not come out as asked, so it is not offered for download.',
  checkStillOpens: 'Opened again, it opened without the new password.',
  checkNoPassword: 'Opened again, the new password did not open it.',
  checkOwner: 'Opened again, the owner password was not accepted.',
  checkCipher: 'Opened again, it was not encrypted with 256-bit AES.',
  checkPermissions: 'Opened again, its permissions were not the ones chosen.',
  checkStillEncrypted: 'Opened again, it was still encrypted.',
});
