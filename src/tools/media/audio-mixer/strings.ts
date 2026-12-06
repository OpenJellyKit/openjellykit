import { pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('media/audio-mixer', {
  // Options for the whole mix.
  sampleRate: 'Sample rate',
  highest: 'Highest of the tracks',
  rate44: '44.1 kHz',
  rate48: '48 kHz',
  curve: 'Fade shape',
  equalPower: 'Smooth (equal power)',
  sCurve: 'Gentle start and finish (S-curve)',
  linear: 'Straight line (linear)',
  autoLower: 'Lower the mix if it would clip',
  autoLowerHelp:
    'When the tracks together go past full scale, the whole mix is turned down just enough to fit.',
  bitDepth: 'Save as',
  bits16: 'WAV 16-bit',
  bits24: 'WAV 24-bit',
  bits32f: 'WAV 32-bit float',
  optionsTitle: 'Mix settings',

  // Adding tracks.
  dropTitle: 'Drop audio files here',
  dropHint: (count: number) => `Up to ${count} tracks. Each one is decoded and held in memory.`,
  emptyTitle: 'No tracks yet',
  emptyText:
    'Add two or more audio files to layer them on one timeline, or try two short tones made here.',
  sample: 'Try sample tracks',
  samplePad: 'Sample pad.wav',
  sampleChime: 'Sample chime.wav',
  decodingFile: (name: string, index: number, count: number) =>
    `Decoding “${name}” (${index} of ${count})`,
  cancel: 'Cancel',
  cannotAdd: (name: string) => `“${name}” could not be added.`,
  overBudget: (minutes: number) =>
    `The tracks together would be more than about ${minutes} minutes of stereo audio at 48 kHz once decoded, which is as much as this tool holds in memory.`,
  overBudgetDetail: 'Remove a track or shorten this file first.',
  dismiss: 'Dismiss',

  // A track.
  tracksTitle: (count: number) => pluralize(count, 'track'),
  trackHeading: (position: number, name: string) => `Track ${position}: ${name}`,
  trackLabel: (position: number, name: string) => `track ${position} (${name})`,
  trackFacts: (length: string, channels: string, rate: string) =>
    `${length} · ${channels} · ${rate}`,
  mono: 'mono',
  stereo: 'stereo',
  channelCount: (count: number) => `${count} channels`,
  kilohertz: (khz: string) => `${khz} kHz`,
  offsetOf: (n: number) => `Track ${n} starts at`,
  offsetHelp: 'Seconds into the mix. Below 0 leaves out the start of the track.',
  gainOf: (n: number) => `Track ${n} volume`,
  gainHelp: '0 keeps the level; −6 is about half.',
  fadeInOf: (n: number) => `Track ${n} fade in`,
  fadeOutOf: (n: number) => `Track ${n} fade out`,
  secondsUnit: 's',
  dbUnit: 'dB',
  muteOf: (n: number) => `Mute track ${n}`,
  soloOf: (n: number) => `Solo track ${n}`,
  moveUp: (name: string) => `Move ${name} up`,
  moveDown: (name: string) => `Move ${name} down`,
  remove: (name: string) => `Remove ${name}`,
  clearAll: 'Remove all tracks',
  moved: (name: string, position: number, count: number) =>
    `${name} is now track ${position} of ${count}.`,
  removed: (name: string) => `${name} removed.`,
  cleared: 'All tracks removed.',
  added: (count: number) => `${pluralize(count, 'track')} added.`,
  notHeard: 'Not heard',
  fadeInClamped: (name: string) =>
    `The fade-in of ${name} is longer than the part of it that is heard, so it covers all of it.`,
  fadeOutClamped: (name: string) =>
    `The fade-out of ${name} is longer than the part of it that is heard, so it covers all of it.`,

  // The plan and the timeline.
  timelineTitle: 'Timeline',
  timelineRow: (n: number, from: string, to: string) => `Track ${n}: ${from} to ${to}`,
  timelineMuted: (n: number) => `Track ${n}: not heard`,
  willMake: (size: string, length: string, channels: string, rate: string) =>
    `The result will be a WAV file of about ${size}: ${length}, ${channels}, ${rate}.`,

  // Mixing.
  mix: 'Mix tracks',
  mixing: (track: number, count: number) => `Mixing track ${track} of ${count}`,
  writing: 'Writing the WAV file',
  previewLabel: 'Preview of the mix',
  resultTitle: 'Mix',
  fileFacts: (size: string, rate: string) => `The file is ${size} at ${rate}.`,
  silentMix: 'The mix is silent.',
  download: (name: string) => `Download ${name}`,
  outdated: 'The tracks or settings changed after this mix. Mix again to hear the changes.',
  done: (count: number, length: string, channels: string) =>
    `Mixed ${pluralize(count, 'track')} into ${length} of ${channels} audio.`,
  peakIs: (db: string) => `Peak level: ${db} dB.`,
  lowered: (db: string) =>
    `The tracks together went past full scale, so the whole mix was lowered by ${db} dB to fit. Nothing was cut off.`,
  clipped: (count: string) =>
    `${count} samples go past full scale and are cut off at full scale in this file, which can sound like crackling. Lower some track volumes, or turn on “Lower the mix if it would clip”.`,
  clippedFloat: (count: string) =>
    `${count} samples go past full scale. A 32-bit float file keeps them, but they will be cut off when it is played or converted. Lower some track volumes, or turn on “Lower the mix if it would clip”.`,

  // Errors from the logic.
  noTracks: 'Add at least one track to mix.',
  tooManyTracks: (count: number) => `This tool mixes up to ${count} tracks at once.`,
  nothingHeard: 'Every track is muted, or muted and not soloed, so the mix would be silent.',
  badRate: 'The sample rate must be between 3,000 and 384,000 Hz.',
  badOffset: (name: string, max: number) =>
    `The start of ${name} must be a number of seconds between −${max} and ${max}.`,
  badGain: (name: string, min: number, max: number) =>
    `The volume of ${name} must be between ${min} and +${max} dB.`,
  badFade: (name: string, max: number) =>
    `The fades of ${name} must be between 0 and ${max} seconds.`,
  startsTooEarly: (name: string) =>
    `The start of ${name} is so far before the mix that none of it would be heard. Move its start later.`,
  resultTooLong: (minutes: number) =>
    `The mix would be longer than about ${minutes} minutes of stereo audio at 48 kHz, which is as much as this tool can make in memory. Move the tracks closer together or remove one.`,
});
