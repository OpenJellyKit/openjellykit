import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('media/tap-tempo', {
  form: 'Tapping',
  result: 'Tempo',
  averaged: 'Average over',
  averagedHelp: 'The tempo is the mean gap between this many of your latest taps.',
  tapsUnit: 'taps',
  resetAfter: 'Start again after a pause of',
  resetAfterHelp: 'A longer gap than this means the next tap begins a new count.',
  secondsUnit: 's',
  tap: 'Tap',
  reset: 'Start again',
  keyHint: 'Tap the button, or press T anywhere on the page. Space and Enter work on the button.',
  bpm: 'Beats per minute',
  rounded: 'Rounded',
  interval: 'Between taps',
  tapsCounted: 'Taps counted',
  steadiness: 'Steadiness',
  averagedOverLabel: 'Averaged over',
  steady: 'Steady',
  fair: 'Fairly steady',
  uneven: 'Uneven: treat the tempo as a rough guide',
  unknownSteadiness: 'Tap a third time to see how even your taps are',
  noTaps: 'Tap at least twice to get a tempo.',
  oneTap: 'One tap so far. Keep tapping.',
  counting: 'Counting your taps. The tempo below follows each one and is announced when you pause.',
  lapsed: 'Paused: the next tap starts a new count. The tempo above is from your last run.',
  milliseconds: (value: string) => `${value} ms`,
  spread: (deviation: string, percent: string) =>
    `Your gaps varied by ${deviation} ms on average (${percent} % of the gap).`,
  tapsUsed: (count: number) => `Your last ${pluralize(count, 'tap')}`,
  summary: (bpm: string, taps: number) => `${bpm} beats per minute from ${pluralize(taps, 'tap')}`,
  how: (averaged: number, pause: string) =>
    `The tempo is the mean gap between your last ${pluralize(averaged, 'tap')}. A pause longer than ${pause} seconds starts a new count. A key held down counts once.`,
});
