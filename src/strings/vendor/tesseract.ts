import { defineStrings } from '@/lib/strings';

export const s = defineStrings('lib/vendor/tesseract', {
  loadingTextRecognitionEngine: 'Loading text recognition engine',
  startingTextRecognitionEngine: 'Starting text recognition engine',
  loadingEnglishLanguageModel: 'Loading English language model',
  preparing: 'Preparing',
  readingText: 'Reading text',
  working: 'Working',
  theTextRecognitionEngine: 'The text recognition engine could not start in this browser.',
  offlineFirstRun: (megabytes: number) =>
    `This tool downloads its text-recognition engine (about ${megabytes} MB) the first time. You are offline. Connect, run it once, and it will work offline after that.`,
});
