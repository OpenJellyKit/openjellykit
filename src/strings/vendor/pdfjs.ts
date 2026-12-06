import { defineStrings } from '@/lib/strings';

export const s = defineStrings('lib/vendor/pdfjs', {
  thisPdfIsPasswordProtected: 'This PDF is password protected.',
  removeThePasswordFirst: 'Remove the password first, then try again.',
  thatFileCouldNot: 'That file could not be read as a PDF.',
  offlineFirstRun: (megabytes: number) =>
    `This tool downloads its PDF engine (about ${megabytes} MB) the first time. You are offline. Connect, run it once, and it will work offline after that.`,
  engineCouldNotStart: 'The PDF engine could not start in this browser.',
});
