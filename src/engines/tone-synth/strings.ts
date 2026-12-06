import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/tone-synth', {
  badRate: 'The sample rate must be between 8,000 and 192,000 Hz.',
  badLength: (maxMinutes: number) =>
    `The length must be more than 0 seconds and at most ${maxMinutes} minutes.`,
  badChannels: 'A sound needs between 1 and 8 channels.',
  badFrequency: (lowest: string) => `Each frequency must be at least ${lowest} Hz.`,
  aboveNyquist: (frequency: string, rate: string, limit: string) =>
    `${frequency} Hz is too high for a ${rate} Hz sample rate, which holds frequencies up to ${limit} Hz.`,
  aboveNyquistDetail: 'Lower the frequency, or choose a higher sample rate.',
  badGain: 'Each level must be a number between 0 and 1.',
  badWindow: 'Each tone must end after it starts, within the length of the sound.',
  tooManyTones: (max: number) => `A sound can hold at most ${max} tones.`,
  noPlayback:
    'This browser cannot play generated sound. Open this page in a current version of Chrome, Edge, Firefox or Safari, or download the WAV instead.',
});
