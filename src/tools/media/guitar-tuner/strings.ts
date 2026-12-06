import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('media/guitar-tuner', {
  tuning: 'Tuning',
  chromatic: 'Chromatic (any note)',
  guitarStandard: 'Guitar: standard (E A D G B E)',
  guitarHalfDown: 'Guitar: half step down (E♭ A♭ D♭ G♭ B♭ E♭)',
  guitarDropD: 'Guitar: drop D (D A D G B E)',
  guitarDadgad: 'Guitar: DADGAD',
  guitarOpenG: 'Guitar: open G (D G D G B D)',
  bassStandard: 'Bass, 4 strings: standard (E A D G)',
  bassDropD: 'Bass, 4 strings: drop D (D A D G)',
  ukuleleStandard: 'Ukulele: standard (G C E A)',
  ukuleleLowG: 'Ukulele: low G (G C E A)',
  a4: 'Reference A4',
  a4Help: 'The pitch of the A above middle C. 440 Hz is the usual standard.',
  hertz: 'Hz',

  microphone: 'Microphone',
  defaultMicrophone: 'Default microphone',
  tunerPane: 'Tuner',
  turnOn: 'Start tuning',
  turnOff: 'Stop',
  starting: 'Asking for the microphone…',
  offTitle: 'The tuner is not listening',
  offText:
    'Start it and allow the microphone when the browser asks. Then play one string at a time and let it ring.',
  listening: 'Listening… play one string and let it ring.',
  readingLine: (hertz: string, cents: string) => `${hertz} Hz · ${cents} cents`,
  targetString: (note: string, frequency: string) => `Target string ${note}, ${frequency} Hz`,
  targetNote: (note: string, frequency: string) => `Nearest note ${note}, ${frequency} Hz`,
  inTune: 'In tune',
  flat: (cents: number) => `Flat by ${pluralize(cents, 'cent')}: tune up`,
  sharp: (cents: number) => `Sharp by ${pluralize(cents, 'cent')}: tune down`,
  offsetMeter: 'Offset from the target',
  flatEnd: 'Flat',
  sharpEnd: 'Sharp',
  holding: 'Last reading; the sound has faded',
  stringsHeading: 'Strings',
  stringItem: (number: number, note: string, frequency: string) =>
    `String ${number}: ${note}, ${frequency} Hz`,
  nearestString: 'Nearest',
  announce: (note: string, verdict: string) => `${note}. ${verdict}.`,
  micEnded: 'The microphone stopped. It may have been unplugged or taken by another app.',
  noAudio:
    'This browser cannot analyse sound from the microphone (it has no Web Audio). Try a current version of Chrome, Edge, Firefox or Safari.',
  hint: 'Play one string at a time, close to the microphone, and let it ring. Pluck again if the reading fades.',
  privacy:
    'The sound is analysed in this tab as it arrives. Nothing is recorded, uploaded or kept, and the microphone is released when you press Stop or leave the page.',
});
