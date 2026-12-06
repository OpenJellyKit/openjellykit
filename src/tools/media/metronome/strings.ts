import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('media/metronome', {
  bpm: 'Tempo',
  bpmUnit: 'BPM',
  signature: 'Time signature',
  accent: 'Accent the first beat',
  accentHelp: 'A higher, louder click on beat one of every bar.',
  volume: 'Volume',
  percent: '%',
  bars: 'Bars in the file',
  sampleRate: 'Sample rate',
  rate44: '44.1 kHz',
  rate48: '48 kHz',
  controls: 'Metronome',
  fileTitle: 'Click track file',
  beats: 'Beats',
  start: 'Start',
  stop: 'Stop',
  tap: 'Tap tempo',
  tapHelp: 'Tap at least twice in time with the music; the tempo follows your last eight taps.',
  tapped: (bpm: number) => `Tapped tempo: ${bpm} BPM.`,
  makeFile: 'Make WAV file',
  cancel: 'Cancel',
  preparing: 'Preparing the click track…',
  downloadName: (name: string) => `Download ${name}`,
  fileReady: (name: string, length: string, size: string) =>
    `${name} is ready: ${length} long (${size}).`,
  beatOf: (beat: number, beats: number) => `Beat ${beat} of ${beats}`,
  playing: (bpm: number, signature: string) => `Playing at ${bpm} BPM in ${signature}.`,
  silent: (bpm: number, signature: string) =>
    `No sound: this device is not giving the browser an audio output. The beat is shown at ${bpm} BPM in ${signature}.`,
  stopped: 'Stopped.',
  idle: 'Press Start to hear the clicks, or make a WAV click track to use elsewhere.',
  noAudio:
    'This browser cannot play sound from a web page. You can still make the click track as a WAV file.',
  badBpm: (min: number, max: number) => `Choose a tempo from ${min} to ${max} BPM.`,
  badBars: (max: number) => `Choose from 1 to ${max} bars.`,
  tooLong: (minutes: number) =>
    `That click track would be longer than ${minutes} minutes. Choose fewer bars or a faster tempo.`,
  badSignature: 'Choose one of the listed time signatures.',
  badRate: 'Choose a sample rate of 44.1 or 48 kHz.',
});
