import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('media/virtual-piano', {
  timbre: 'Sound',
  piano: 'Piano',
  electric: 'Electric piano',
  organ: 'Organ',
  synth: 'Soft synth',
  octave: 'Lowest C',
  octaveName: (octave: number) => `C${octave}`,
  volume: 'Volume',
  percent: '%',
  sustain: 'Sustain pedal',
  sustainHelp: 'Notes keep ringing after you let go. You can also hold the space bar.',
  labels: 'Show computer keys',
  controls: 'Piano',
  keyboardLabel: (low: string, high: string) =>
    `Piano keyboard from ${low} to ${high}. Type the letters A to apostrophe for white keys and W, E, T, Y, U, O, P for black keys; Z and X change octave; hold space to sustain.`,
  noteLabel: (pitch: string, octave: number) => `${pitch}${octave}`,
  keyHelp:
    'Tap or click the keys, or select the keyboard and type: A S D F G H J K L ; ’ play the white keys and W E T Y U O P the black ones. Z and X move down and up an octave; hold the space bar to sustain.',
  focusHint: 'Select the keyboard to play it with your computer keys.',
  playing: (notes: string) => `Playing ${notes}.`,
  silent: 'Ready. Nothing is playing.',
  sustained: 'Sustain is on.',
  noAudio:
    'This browser cannot make sound from a web page, so the piano cannot play. An up-to-date browser can.',
  stopAll: 'Stop all notes',
  octaveDown: 'Octave down',
  octaveUp: 'Octave up',
  range: (low: string, high: string) => `${low} to ${high}`,
});
