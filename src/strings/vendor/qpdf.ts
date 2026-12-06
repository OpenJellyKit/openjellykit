import { defineStrings } from '@/lib/strings';

export const s = defineStrings('lib/vendor/qpdf', {
  wrongPassword: 'That password does not open this PDF.',
  wrongPasswordDetail: 'Check it for typing mistakes and capital letters, then try again.',
  passwordRequired: 'This PDF needs a password to open.',
  passwordRequiredDetail: 'Enter its password, then try again.',
  damaged: 'This file could not be read as a PDF.',
  damagedDetail: (reason: string) =>
    `It may be damaged, or not a PDF at all. The engine said: ${reason}`,
  outOfMemory: 'This browser ran out of memory while working on this PDF.',
  outOfMemoryDetail: 'Close other tabs and try again, or try a smaller file.',
  startFailed: 'The PDF engine could not start in this browser.',
  failed: 'The PDF engine could not finish this job.',
  workerStopped: 'The engine stopped before it could start the job.',
  resultLost: 'The result could not be passed back to the page.',
  ownerPasswordRequired: 'Set an owner password.',
  ownerPasswordRequiredDetail:
    'Without one, anyone who can open the file could also remove its restrictions.',
  ownerPasswordSame: 'Use an owner password that differs from the open password.',
  ownerPasswordSameDetail:
    'With the same password for both, anyone who can open the file could also remove its restrictions.',
  passwordTooLong: 'That password is too long.',
  passwordTooLongDetail: (bytes: number) =>
    `A PDF password can be at most 127 bytes; this one is ${bytes}. Letters with accents and symbols take two to four bytes each.`,
  passwordHasNul: 'That password contains a character a PDF password cannot hold.',
  passwordHasNulDetail: 'Remove any invisible control characters, then try again.',
});
