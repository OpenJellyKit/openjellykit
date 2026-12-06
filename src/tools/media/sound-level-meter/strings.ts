import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('media/sound-level-meter', {
  response: 'Response',
  fast: 'Fast (0.125 s)',
  slow: 'Slow (1 s)',
  responseHelp: 'How quickly the level follows the sound. Slow is steadier for changing noise.',

  microphone: 'Microphone',
  defaultMicrophone: 'Default microphone',
  meterPane: 'Level',
  turnOn: 'Start measuring',
  turnOff: 'Stop',
  starting: 'Asking for the microphone…',
  offTitle: 'The meter is not listening',
  offText:
    'Start it and allow the microphone when the browser asks. The level is measured relative to the loudest sound the microphone can pass.',

  current: 'Level now',
  dbfs: (value: string) => `${value} dBFS`,
  silent: 'Silent',
  levelMeter: 'Level now, in dBFS',
  peakHold: 'Peak hold',
  peakHint: 'The highest single sample since the last reset.',
  resetPeak: 'Reset peak',
  clipping: 'The sound reached full scale: the loudest parts may be cut off (clipped).',
  sessionHeading: 'Since you started',
  minimum: 'Minimum',
  average: 'Average',
  averageHint: 'Energy average, as sound meters average.',
  maximum: 'Maximum',
  measuredFor: 'Measured for',
  resetAll: 'Reset all',

  historyHeading: 'Last 60 seconds',
  historyEmpty: 'The graph fills in as the meter runs.',
  historyAlt: (seconds: number, low: string, high: string, now: string) =>
    `Level over the last ${seconds} seconds: lowest ${low}, highest ${high}, now ${now}.`,
  historyAltEmpty: 'Level history: nothing measured yet.',
  axisLabel: (db: number) => `${db}`,
  graphCaption: 'Levels in dBFS, newest at the right. Dashed lines at −20, −40 and −60.',

  relativeNote:
    'Readings are dBFS: decibels below the loudest sound the microphone can pass (0 dBFS). They are relative, not calibrated sound pressure (dB SPL): the same room reads differently on another microphone, at another input volume, or in another browser. Compare readings made with the same setup.',
  processingOff:
    'The browser’s automatic gain, noise suppression and echo cancellation are asked to be off, because each one changes the level on purpose: automatic gain raises quiet sound and lowers loud sound, so a meter would read nearly the same everywhere.',
  processingKept: (names: string) =>
    `This browser kept ${names} on, so levels may be evened out and are less comparable.`,
  autoGain: 'automatic gain',
  noiseSuppression: 'noise suppression',
  echoCancellation: 'echo cancellation',
  micEnded: 'The microphone stopped. It may have been unplugged or taken by another app.',
  noAudio:
    'This browser cannot measure sound from the microphone (it has no Web Audio). Try a current version of Chrome, Edge, Firefox or Safari.',
  announce: (level: string) => `Level ${level}.`,
  privacy:
    'The sound is measured in this tab as it arrives. Nothing is recorded, uploaded or kept, and the microphone is released when you press Stop or leave the page.',
});
