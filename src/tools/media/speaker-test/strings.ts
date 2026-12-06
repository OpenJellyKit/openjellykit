import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('media/speaker-test', {
  level: 'Level',
  levelHelp: 'How loud the tones are, below the loudest the browser can play. Start low.',
  dbfs: 'dBFS',
  tests: 'Tests',
  left: 'Left',
  right: 'Right',
  both: 'Both',
  alternate: 'Left, then right',
  sweep: 'Sweep 20 Hz to 20 kHz',
  stop: 'Stop',
  escapeHint: 'Escape also stops the sound. Leaving or hiding the page stops it too.',
  nowPlaying: 'Now playing',
  idle: 'Nothing is playing.',
  stopped: 'Stopped.',
  playingLeft: 'Left speaker only',
  playingRight: 'Right speaker only',
  playingBoth: 'Both speakers together',
  playingSweep: (to: string) => `Sweep on both speakers, rising from 20 Hz to ${to} Hz`,
  sweepNow: (hz: string) => `${hz} Hz`,
  volumeWarning:
    'Turn your device’s volume down before you start, then raise it slowly. Test tones are pure and steady, which makes them seem louder than music.',
  sweepWarning:
    'The sweep ends with very high tones. Keep the volume where the low tones are comfortable: a high tone you cannot hear can still be loud, and can be unpleasant for others or harm small speakers.',
  silent:
    'No sound: this device is not giving the browser an audio output. The test still runs on screen and ends on time.',
  honestyTitle: 'You are the judge',
  honesty:
    'This page cannot hear your speakers; it only sends sound to each channel. Listen for where each tone comes from. If “Left” and “Right” both come from the middle or from the same place, the output is mono: a phone’s single speaker, many Bluetooth speakers and some sound settings mix the two channels into one. If “Left” comes from the right, the speakers or cables are swapped.',
  channelsReported: (count: number) =>
    `The browser reports that this output takes up to ${pluralize(count, 'channel')}. That is what the browser is told about the output, not a check of your speakers.`,
  channelsMono:
    'The browser reports that this output takes 1 channel: it is mono. Left and Right both play through that one channel, so they cannot be told apart here.',
  channelsSurround: (count: number) =>
    `The browser reports that this output takes up to ${count} channels. These tests are stereo: Left and Right are meant for the front left and front right speakers, though some systems spread stereo over the others too.`,
  channelsUnreported:
    'The browser does not say how many channels this output takes. Listen to tell.',
  channelsUnknown: 'Play a test to see how many channels the browser reports for this output.',
  noAudio: 'This browser cannot play generated sound: it has no Web Audio.',
  sweepRateNote: (rate: string, top: string) =>
    `This output runs at ${rate} Hz, so the sweep stops at ${top} Hz: a tone must stay well under half the sample rate.`,
});
