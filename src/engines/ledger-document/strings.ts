import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/ledger-document', {
  notAnAmount: (text: string) => `“${text}” is not an amount.`,
  notAnAmountDetail: 'Use digits with a point for decimals: 1250.75 or 1,250.75.',
  tooManyDecimals: (text: string, digits: number) =>
    digits === 0
      ? `“${text}” has decimals, but this currency has none.`
      : `“${text}” has more than ${digits} decimal places.`,
  amountTooLarge: (text: string) => `“${text}” is too large an amount.`,
  notAPercent: (text: string) => `“${text}” is not a percentage.`,
  notAPercentDetail: 'Use a number from 0 to 100, with up to four decimals: 7.25.',
  cannotWrite: (characters: string) => `The PDF cannot contain these characters: ${characters}`,
  cannotWriteDetail:
    'PDFs made here use the standard PDF fonts, which cover English and Western European languages. Replace or remove the characters, or export CSV, which keeps every character.',
  encryptedAttachment: (name: string) =>
    `${name} is a password-protected PDF, so its pages cannot be added.`,
  encryptedAttachmentDetail: 'Remove the password first, or attach a screenshot of it instead.',
  unreadableAttachment: (name: string) => `${name} could not be read as a PDF.`,
  unreadableImage: (name: string) => `${name} could not be added as an image.`,
  pageOf: (page: number, total: number) => `Page ${page} of ${total}`,
  attachmentCaption: (index: number, name: string) => `Attachment ${index}: ${name}`,
  continued: 'continued',
});
