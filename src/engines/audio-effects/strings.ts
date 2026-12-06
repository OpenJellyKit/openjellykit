import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/audio-effects', {
  badAudio: 'This audio cannot be processed: its channels are missing or of different lengths.',
  badRate: 'The sample rate must be between 3,000 and 384,000 Hz.',
  tooManyChannels: 'This effect takes mono or stereo audio.',
  badFrequency: (low: string, high: string) =>
    `A filter frequency must be between ${low} Hz and ${high} Hz at this sample rate.`,
  badQ: 'A filter’s Q must be between 0.1 and 24.',
  badFilterGain: 'A filter’s gain must be between -36 and +36 dB.',
  badFilterType: 'That is not a filter this tool knows.',
  badDelayTime: 'An echo’s delay must be between 1 millisecond and 2 seconds.',
  badFeedback: 'An echo’s feedback must be between 0 and 95%.',
  badMix: 'The mix must be between 0 and 100%.',
  badSize: 'The room size must be between 0 and 100%.',
  badDecay: 'The reverb time must be between 0.1 and 20 seconds.',
  badDamping: 'The damping must be between 0 and 100%.',
  badPreDelay: 'The pre-delay must be between 0 and 250 milliseconds.',
  badSeed: 'The reverb seed must be a whole number from 0 to 4,294,967,295.',
  badCarrier: 'The modulation frequency must be between 1 and 5,000 Hz.',
  badDrive: 'The drive must be between 1 and 30.',
  badGain: 'The gain must be between -60 and +36 dB.',
  badCeiling: 'The limiter’s ceiling must be between -20 and 0 dB.',
  badRelease: 'The limiter’s release must be between 10 milliseconds and 2 seconds.',
  badLookahead: 'The limiter’s look-ahead must be between 0.5 and 20 milliseconds.',
  badPeriod: 'One turn must take between 1 and 120 seconds.',
  badDirection: 'The direction must be clockwise or counterclockwise.',
  badSpeed: 'The speed must be between 0.25× and 4×.',
  badPitch: 'The pitch shift must be between -24 and +24 semitones.',
  badEffect: 'That is not an effect this tool knows.',
  tooLongChain: 'An effect chain can have at most 32 steps.',
  noFile: 'Choose an audio file first.',
  sourceTooLong: (minutes: string) =>
    `This audio is too long for this tool, which takes up to ${minutes} minutes. Cut it into shorter parts first.`,
  resultTooLong: (minutes: string, limit: string) =>
    `The result would be about ${minutes} minutes long, more than this tool can hold in memory (about ${limit} minutes of stereo audio).`,
  resultTooLongDetail: 'Choose settings that make it shorter, or cut the file into parts first.',
});
