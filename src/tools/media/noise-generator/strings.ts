import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('media/noise-generator', {
  color: 'Noise color',
  white: 'White',
  pink: 'Pink',
  brown: 'Brown',
  volume: 'Volume',
  percent: '%',
  stereo: 'Stereo',
  stereoHelp: 'A different noise in each ear, which sounds wider than the same noise in both.',
  timer: 'Stop after',
  timerOff: 'No timer',
  minutes: (count: number) => `${count} min`,
  exportLength: 'File length',
  seconds: 's',
  sampleRate: 'Sample rate',
  rate44: '44.1 kHz',
  rate48: '48 kHz',
  controls: 'Noise',
  play: 'Play',
  stop: 'Stop',
  makeFile: 'Make WAV file',
  cancel: 'Cancel',
  downloadName: (name: string) => `Download ${name}`,
  preparing: 'Preparing the WAV file…',
  playing: (color: string) => `Playing ${color.toLowerCase()} noise.`,
  playingFor: (color: string, timer: string) =>
    `Playing ${color.toLowerCase()} noise. Stops after ${timer}.`,
  silent: (color: string) =>
    `No sound: this device is not giving the browser an audio output, so the ${color.toLowerCase()} noise cannot be heard.`,
  silentFor: (color: string, timer: string) =>
    `No sound: this device is not giving the browser an audio output, so the ${color.toLowerCase()} noise cannot be heard. The timer still stops it after ${timer}.`,
  stopsIn: (remaining: string) => `Stops in ${remaining}.`,
  stopped: 'Stopped.',
  timerDone: 'The timer ran out, so the noise stopped.',
  idle: 'Press Play to listen, or download a WAV file of the length you choose.',
  fileReady: (name: string, size: string) => `${name} is ready (${size}).`,
  noAudio:
    'This browser cannot play sound from a web page. You can still download the noise as a WAV file.',
  badLength: (max: number) => `Choose a file length from 1 to ${max} seconds.`,
  badRate: 'Choose a sample rate of 44.1 or 48 kHz.',
  badVolume: 'Choose a volume from 0 to 100%.',
});
