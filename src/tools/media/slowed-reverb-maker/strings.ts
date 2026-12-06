import { formatBytes } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('media/slowed-reverb-maker', {
  speed: 'Speed',
  times: '×',
  speedHelp:
    'Played slower like a tape, so the pitch falls with the speed: 0.85× is about 3 semitones lower.',
  size: 'Room size',
  sizeHelp: 'A small room gives a short, close reverb; a large hall a long, spacious one.',
  mix: 'Reverb mix',
  mixHelp: 'How much of the reverb you hear against the song itself.',
  percent: '%',
  bitDepth: 'Save as',
  bits16: 'WAV 16-bit',
  bits24: 'WAV 24-bit',
  badSpeed: 'The speed must be between 0.5× and 1×.',
  badPercent: 'Room size and mix must be whole numbers from 0 to 100.',
  nothingToDo: 'At 1× with no reverb the song would come out unchanged.',
  nothingToDoDetail: 'Slow it down a little, or raise the reverb mix.',

  dropTitle: 'Drop a song here',
  dropHint:
    'Any audio file this browser can play: MP3, WAV, M4A, Ogg and more. Nothing is uploaded.',
  chooseAnother: 'Choose another song',
  reading: 'Reading the song',
  settings: 'Slowed and reverb',
  facts: (length: string, rate: string, channels: number) =>
    `${length} · ${rate} kHz · ${channels === 1 ? 'mono' : channels === 2 ? 'stereo' : `${channels} channels`}`,
  willMake: (bits: string, channels: number, length: string, bytes: number) =>
    `The result is a ${bits}-bit ${channels === 1 ? 'mono' : 'stereo'} WAV file, ${length} long, about ${formatBytes(bytes)}.`,
  semitonesLower: (semitones: string) => `At this speed the pitch is ${semitones} semitones lower.`,
  previewFrom: 'Preview starts at',
  seconds: 's',
  preview: (seconds: number) => `Preview ${seconds} seconds`,
  save: 'Make WAV',
  cancel: 'Cancel',
  decoding: 'Reading the song again',
  rendering: 'Slowing down and adding reverb',
  previewing: 'Making the preview',
  previewTitle: 'Preview',
  previewOf: (from: string, to: string) =>
    `A preview of ${from} to ${to} of the original with these settings. Make WAV does the whole song.`,
  previewPlayer: 'Play the preview',
  result: 'Your file',
  done: (length: string, bytes: number) =>
    `Ready: a WAV file ${length} long, ${formatBytes(bytes)}.`,
  limited: (db: string) =>
    `The loudest moments were turned down by up to ${db} dB so that nothing clips.`,
  resultPlayer: 'Play the slowed and reverb version',
  download: (name: string) => `Download ${name}`,
});
