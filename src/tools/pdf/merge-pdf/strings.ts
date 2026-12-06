import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('pdf/merge-pdf', {
  mergePdfs: 'Merge PDFs',
  dropPdfsHere: 'Drop PDFs here',
  orClickToChoose: 'or click to choose them. Add at least two.',
  pageCount: (count: number) => pluralize(count, 'page'),
  adding: (name: string) => `Adding ${name}`,
  merged: (count: number) => `Merged ${pluralize(count, 'file')} into one PDF`,
  isPasswordProtected: (name: string) => `“${name}” is password protected.`,
  removeThePasswordFrom: 'Remove the password from that file, then try again.',
  couldNotBeRead: (name: string) => `“${name}” could not be read as a PDF.`,
  theFileMayBe: 'The file may be damaged, or it may not be a PDF at all.',
  addAtLeastOnePdf: 'Add at least one PDF.',
  thosePdfsContainNoPages: 'Those PDFs contain no pages.',
  isEncrypted: (name: string) => `“${name}” is encrypted.`,
  cannotReadEncrypted:
    'This tool cannot read encrypted PDFs. Remove the protection from that file, then try again.',
  passwordLeftOut: 'Password-protected. It will be left out.',
  restrictedLeftOut: 'Encrypted with restrictions. It will be left out.',
  encryptedLeftOut: 'Encrypted. It will be left out.',
  needReadable: (count: number) =>
    `Merging needs at least ${pluralize(count, 'PDF')} that can be read.`,
  leftOutEncrypted: (count: number) =>
    count === 1
      ? '1 encrypted file is left out. Add another PDF, or remove the protection from that file.'
      : `${pluralize(count, 'encrypted file')} are left out. Add other PDFs, or remove the protection from those files.`,
  restrictedEncrypted:
    'It opens without a password, but its contents are still encrypted to limit printing, copying or editing, and this tool cannot read them. Remove the restrictions from that file, then try again.',
});
