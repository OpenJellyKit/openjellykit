import { defineStrings } from '@/lib/strings';

/**
 * The words shown when the result bar's code could not be fetched. Kept apart
 * from the bar's own table so that a tool page does not download the bar's
 * words before there is a result.
 */
export const s = defineStrings('ui/result-loading', {
  loadFailed: 'The save and share buttons could not be loaded.',
  loadFailedDetail: 'Your result is still here. Check your connection, then try again.',
  tryAgain: 'Try again',
});
