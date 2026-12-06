import { defineStrings } from '@/lib/strings';

export const s = defineStrings('lib/vendor/mp3', {
  noAudio: 'There is no audio to encode.',
  noAudioDetail: 'The recording is empty. Choose a file or recording with sound in it.',
  tooManyChannels: (count: number) => `MP3 holds one or two channels; this audio has ${count}.`,
  tooManyChannelsDetail: 'Mix it down to stereo or mono first, then try again.',
  unevenChannels: 'The channels of this audio are not the same length.',
  badSampleRate: (rate: number) => `${rate} samples per second is not a sample rate.`,
  badSetting: 'Choose a bitrate or a quality for the MP3, not both.',
  badBitrate: (kbps: number) => `${kbps} kbps is not a bitrate an MP3 can use.`,
  badQuality: (quality: number) =>
    `${quality} is not an MP3 quality. Use 0 (best) to 9 (smallest file).`,
  outOfMemory: 'This browser ran out of memory while encoding the MP3.',
  outOfMemoryDetail: 'Close other tabs and try again, or try a shorter recording.',
  startFailed: 'The MP3 encoder could not start in this browser.',
  startFailedDetail: (reason: string) => `It may not have downloaded completely. ${reason}`,
  offlineFirstRun: (kilobytes: number) =>
    `This tool downloads its MP3 encoder (about ${kilobytes} KB) the first time. You are offline. Connect, run it once, and it will work offline after that.`,
  failed: 'The MP3 encoder could not finish.',
  failedDetail: (code: number) => `The encoder stopped with error ${code}.`,
  wrongBuild: (found: string, wanted: string) =>
    `The encoder file is ${found}; this site needs ${wanted}.`,
  notLoaded: (url: string, status: string) => `${url} could not be loaded (${status}).`,
  workerStopped: 'The encoder stopped before it could finish.',
  resultLost: 'The MP3 could not be passed back to the page.',
});
