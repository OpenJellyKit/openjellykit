import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/timer-clock', {
  enterADuration: 'Enter a duration.',
  durationShape: 'Write it as hours:minutes:seconds, minutes:seconds or a single number.',
  notADuration: (text: string) => `“${text}” is not a duration.`,
  partTooLarge: (text: string) =>
    `In “${text}”, minutes and seconds after the first part must be below 60.`,
  tooLong: 'That is longer than 10,000 hours.',
  noAudio: 'This browser cannot play sounds from a web page.',
  noAudioHint: 'The timer still runs and shows when time is up.',
});
