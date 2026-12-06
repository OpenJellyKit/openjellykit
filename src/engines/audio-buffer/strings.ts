import { defineStrings } from '@/lib/strings';

export const s = defineStrings('engines/audio-buffer', {
  noWebAudio:
    'This browser cannot decode audio. Open this page in a current version of Chrome, Edge, Firefox or Safari.',
  cannotDecode: 'This browser could not read the audio in this file.',
  cannotDecodeDetail:
    'The file may be damaged, have no soundtrack, or use a format this browser does not support (Safari reads Ogg and Opus only from version 17). Try another browser, or save the audio as MP3 or WAV with another program first.',
  noAudio: 'There is no audio in this file.',
  tooLong: (minutes: string) =>
    `This audio is too long to process in the browser. This tool takes up to about ${minutes} minutes of stereo audio at 48 kHz.`,
  tooLongDetail:
    'Decoded audio takes far more memory than the file itself. Cut the file into shorter parts first.',
  wavTooLarge: 'The result would be larger than 4 GB, the most a WAV file can hold.',
  silent: 'This audio is completely silent, so there is no peak to normalize to.',
  needsStereo: 'This needs a stereo file, and this one has a single channel.',
  noSuchChannel: (channel: number, count: number) =>
    `Channel ${channel} does not exist: this file has ${count === 1 ? 'one channel' : `${count} channels`}.`,
  startPastEnd: 'The start time is past the end of the audio.',
  endBeforeStart: 'The end time must be after the start time.',
  lengthIs: (seconds: string) => `The audio is ${seconds} seconds long.`,
  badSpeed: 'The speed must be between 0.25× and 4×.',
  badRate: 'The sample rate must be between 3,000 and 384,000 Hz.',
  differentRates: 'These clips have different sample rates. Resample them to the same rate first.',
  nothingToJoin: 'There is no audio to join.',
  badTempo: 'The tempo must be between 0.25× and 4×.',
  badPitch: 'The pitch shift must be between -24 and +24 semitones.',
  badSilence:
    'The silence threshold must be between -100 and 0 dB, and each duration between 0 and 600 seconds.',
  allSilent: (db: string) =>
    `All of this audio is at or below ${db} dB, so nothing would be left. Choose a lower threshold.`,
  noSilence: 'No silence matched these settings, so nothing was removed.',
  noSilenceDetail:
    'Raise the threshold (for example from -50 to -40 dB) or shorten the minimum length of a pause.',
  badTransition: (seconds: string) =>
    `A gap or crossfade must be between 0 and ${seconds} seconds.`,
  notATime: (text: string) => `“${text}” is not a time.`,
  timeFormats:
    'Write seconds (90), minutes and seconds (1:30) or hours, minutes and seconds (1:02:03).',
  timeUnitsUnder60: 'Minutes and seconds after a colon must be under 60.',
});
