import { defineStrings } from '@/lib/strings';

export const s = defineStrings('media/audio-trimmer', {
  startAt: 'Start at',
  endAt: 'End at',
  endOfFile: 'End of file',
  forExample130Or: 'For example 1:30 or 90.',
  saveAs: 'Save as',
  wav16: 'WAV 16-bit',
  wav24: 'WAV 24-bit',
  wav32f: 'WAV 32-bit float',
  trimAudio: 'Trim audio',
  dropAnAudioFileHere: 'Drop an audio file here',
  decoding: 'Decoding',
  trimming: 'Trimming',
  isNotATime: (text: string) => `“${text}” is not a time.`,
  writeSeconds90Minutes:
    'Write seconds (90), minutes and seconds (1:30), or hours, minutes and seconds (1:02:03).',
  minutesAndSecondsMust: 'Minutes and seconds must be less than 60.',
  theEndTimeMust: 'The end time must be after the start time.',
  theStartTimeIs: 'The start time is past the end of the file.',
  thisFileIsLong: (duration: string) => `This file is ${duration} long.`,
  nothingToTrim: 'Nothing to trim.',
  setAStartTime: 'Set a start time, an end time, or both.',
});
