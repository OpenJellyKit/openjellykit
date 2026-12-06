import { formatBytes } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('media/8d-audio-converter', {
  period: 'Seconds per turn',
  periodHelp: 'How long the sound takes to go once all the way around your head.',
  secondsUnit: 's',
  direction: 'Direction',
  clockwise: 'Clockwise',
  counterclockwise: 'Counterclockwise',
  room: 'Room',
  roomHelp: 'How much reverb surrounds the moving sound. 0 is none.',
  percent: '%',
  bitDepth: 'Save as',
  bits16: 'WAV 16-bit',
  bits24: 'WAV 24-bit',
  badPeriod: 'One turn must take between 2 and 30 seconds.',
  badRoom: 'The room must be a whole number from 0 to 100.',
  badDirection: 'Choose clockwise or counterclockwise.',

  headphones:
    'Made for headphones. This is stereo panning with small cues for front and back plus reverb, not surround sound; on speakers it only moves from side to side.',
  dropTitle: 'Drop a song here',
  dropHint:
    'Any audio file this browser can play: MP3, WAV, M4A, Ogg and more. Nothing is uploaded.',
  chooseAnother: 'Choose another song',
  reading: 'Reading the song',
  settings: 'Movement',
  facts: (length: string, rate: string, channels: number) =>
    `${length} · ${rate} kHz · ${channels === 1 ? 'mono' : channels === 2 ? 'stereo' : `${channels} channels`}`,
  willMake: (bits: string, length: string, bytes: number) =>
    `The result is a ${bits}-bit stereo WAV file, ${length} long, about ${formatBytes(bytes)}.`,
  previewFrom: 'Preview starts at',
  seconds: 's',
  preview: (seconds: number) => `Preview ${seconds} seconds`,
  save: 'Make WAV',
  cancel: 'Cancel',
  decoding: 'Reading the song again',
  rendering: 'Moving the sound around',
  previewing: 'Making the preview',
  previewTitle: 'Preview',
  previewOf: (from: string, to: string) =>
    `A preview of ${from} to ${to} with these settings. Listen on headphones. Make WAV does the whole song.`,
  previewPlayer: 'Play the preview',
  result: 'Your file',
  done: (length: string, bytes: number) =>
    `Ready: a WAV file ${length} long, ${formatBytes(bytes)}.`,
  limited: (db: string) =>
    `The loudest moments were turned down by up to ${db} dB so that nothing clips.`,
  resultPlayer: 'Play the 8D version',
  download: (name: string) => `Download ${name}`,
});
