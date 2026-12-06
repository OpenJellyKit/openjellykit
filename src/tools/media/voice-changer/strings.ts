import { formatBytes } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

export const s = defineStrings('media/voice-changer', {
  voice: 'Voice',
  deep: 'Deep',
  chipmunk: 'Chipmunk',
  robot: 'Robot',
  echo: 'Echo',
  radio: 'Old radio',
  hall: 'Big hall',
  strength: 'Strength',
  percent: '%',
  strengthHelp: 'How far the effect goes. Deep and chipmunk move the pitch by 3 to 9 semitones.',
  bitDepth: 'Save as',
  bits16: 'WAV 16-bit',
  bits24: 'WAV 24-bit',
  badVoice: 'Choose one of the voices in the list.',
  badStrength: 'The strength must be a whole number from 0 to 100.',

  dropTitle: 'Drop a voice recording here',
  dropHint:
    'Any audio file this browser can play: MP3, WAV, M4A, Ogg and more. Nothing is uploaded.',
  chooseAnother: 'Choose another file',
  recordTitle: 'Or record your voice here',
  recordHint:
    'The recording stays in this tab: it is not saved or sent anywhere, and it becomes the file to change when you stop.',
  record: 'Record',
  stop: 'Stop',
  starting: 'Asking for the microphone',
  recording: 'Recording',
  recordingLimit: (minutes: number) => `A recording stops by itself after ${minutes} minutes.`,
  nothingRecorded: 'Nothing was recorded. Try again, and speak for a second or two.',
  recordingName: 'voice',

  reading: 'Reading the audio',
  settings: 'Voice settings',
  facts: (length: string, rate: string, channels: number) =>
    `${length} · ${rate} kHz · ${channels === 1 ? 'mono' : channels === 2 ? 'stereo' : `${channels} channels`}`,
  willMake: (bits: string, length: string, bytes: number) =>
    `The result is a ${bits}-bit WAV file, ${length} long, about ${formatBytes(bytes)}.`,
  previewFrom: 'Preview starts at',
  seconds: 's',
  preview: (seconds: number) => `Preview ${seconds} seconds`,
  save: 'Make WAV',
  cancel: 'Cancel',
  decoding: 'Reading the audio again',
  rendering: 'Changing the voice',
  previewing: 'Making the preview',
  previewTitle: 'Preview',
  previewOf: (from: string, to: string) =>
    `A preview of ${from} to ${to} with these settings. Make WAV changes the whole recording.`,
  previewPlayer: 'Play the preview',
  result: 'Your file',
  done: (length: string, bytes: number) =>
    `Ready: a WAV file ${length} long, ${formatBytes(bytes)}.`,
  limited: (db: string) =>
    `The loudest moments were turned down by up to ${db} dB so that nothing clips.`,
  resultPlayer: 'Play the changed voice',
  download: (name: string) => `Download ${name}`,
});
