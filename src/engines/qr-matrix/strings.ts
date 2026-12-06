import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/qr-matrix', {
  empty: 'There is nothing to put in the QR code yet.',
  tooMuch: 'That is too much content for a QR code.',
  tooMuchDetail: (limit: string) =>
    `A QR code holds at most ${limit} characters, and fewer with accents, symbols or other scripts. Shorten the content.`,
  shortenOrLower: 'Shorten the content or lower the error correction level.',
  shorten: 'Shorten the content.',
  failed: 'The QR code could not be created.',
});
