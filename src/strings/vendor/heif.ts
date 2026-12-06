import { defineStrings } from '@/lib/strings';

export const s = defineStrings('lib/vendor/heif', {
  notHeif: 'This file is not a HEIF or HEIC image.',
  notHeifDetail: 'Check that it is the photo you meant, then try again.',
  damaged: 'This HEIF image could not be read.',
  damagedDetail: (reason: string) => `It may be damaged or incomplete. The decoder said: ${reason}`,
  unsupported: 'This HEIF file uses a kind of image this decoder cannot read.',
  unsupportedDetail:
    'It reads HEIC photos, which are coded with HEVC. Files coded with AV1, JPEG 2000 or other formats are not supported.',
  empty: 'This HEIF file holds no images.',
  tooLarge: 'This image is too large to open here.',
  tooLargeDetail: (megapixels: number, limit: number) =>
    `It holds ${megapixels} megapixels; the most this can open at once is ${limit} megapixels.`,
  outOfMemory: 'This browser ran out of memory while opening the image.',
  outOfMemoryDetail: 'Close other tabs and try again, or try a smaller image.',
  offlineFirstRun: (megabytes: number) =>
    `This tool downloads its HEIF decoder (about ${megabytes} MB) the first time. You are offline. Connect, run it once, and it will work offline after that.`,
  startFailed: 'The HEIF decoder could not start in this browser.',
  startFailedDetail: (reason: string) => `It may not have downloaded completely. ${reason}`,
  workerStopped: 'The decoder stopped before it could finish.',
  resultLost: 'The image could not be passed back to the page.',
});
