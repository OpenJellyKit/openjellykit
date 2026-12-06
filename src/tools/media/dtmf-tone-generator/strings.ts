import { defineStrings } from '@/lib/strings';

export const s = defineStrings('media/dtmf-tone-generator', {
  number: 'Number to dial',
  numberHelp:
    'Digits, * and #. Spaces, dashes, dots, brackets and + are skipped; a comma adds a pause.',
  sample: '+1 (800) 555-0199',
  letters: 'Letters',
  keypadLetters: 'As on a phone keypad',
  extendedKeys: 'A to D keys',
  lettersHelp:
    'A phone keypad dials ABC as 2, DEF as 3 and so on. The A to D keys are a fourth column used by some radio and telephone equipment.',
  toneLength: 'Tone length',
  gapLength: 'Gap between tones',
  pauseLength: 'Pause for a comma',
  ms: 'ms',
  volume: 'Volume',
  volumeHelp: 'The peak of the two tones together. 0 dBFS is the most a file can hold.',
  dbfs: 'dBFS',
  sampleRate: 'Sample rate',
  rate8: '8 kHz (telephone)',
  rate44: '44.1 kHz',
  rate48: '48 kHz',
  bitDepth: 'Save as',
  bits16: 'WAV 16-bit',
  bits24: 'WAV 24-bit',
  bits32f: 'WAV 32-bit float',
  options: 'Options',
  result: 'Tones',
  play: 'Play',
  stop: 'Stop',
  download: 'Download WAV',
  cancel: 'Cancel',
  rendering: 'Making the WAV',
  playing: 'Playing',
  silent:
    'No sound: this device is not giving the browser an audio output. Playback ends when the sound would have.',
  volumeWarning:
    'Start with your device’s volume low. Do not play these tones into a phone line you do not control: they dial exactly like the keys do.',
  keyColumn: 'Key',
  lowColumn: 'Low tone',
  highColumn: 'High tone',
  pause: 'Pause',
  sequence: 'Sequence',
  hertz: (value: number) => `${value} Hz`,
  pauseOf: (ms: string) => `${ms} ms`,
  summary: (keys: number, seconds: string) =>
    `${keys === 1 ? '1 key' : `${keys} keys`}, ${seconds} seconds`,
  nothingToDial: 'Type a number to dial: digits, * or #.',
  notDialable: (characters: string) => `These characters cannot be dialled: ${characters}`,
  notDialableDetail:
    'Use digits 0 to 9, * and #, letters (dialled as on a phone keypad), commas for pauses, and spaces or dashes to group digits.',
  notDialableExtended:
    'With the A to D keys chosen, other letters cannot be dialled. Choose “As on a phone keypad” to dial words.',
  tooManyKeys: (max: number) => `This tool dials at most ${max} keys at a time.`,
});
