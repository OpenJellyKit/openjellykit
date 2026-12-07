import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('media/ringtone-maker', {
  // Options
  fadeIn: 'Fade in',
  fadeOut: 'Fade out',
  secondsUnit: 's',
  normalize: 'Normalize volume',
  normalizeHelp:
    'Raises or lowers the clip so its loudest peak sits at -1 dBFS: as loud as it goes without clipping.',
  format: 'Format',
  mp3: 'MP3',
  wav: 'WAV',
  bitrate: 'MP3 bitrate',
  kbps128: '128 kbps — smaller file',
  kbps192: '192 kbps — standard',
  kbps256: '256 kbps — high quality',
  loop: 'Loop',

  // Intake
  dropTitle: 'Drop a song or a video here',
  dropHint:
    'MP3, WAV, M4A, OGG, FLAC, WebM or a video with sound. One file, opened on your device.',
  emptyTitle: 'No audio yet',
  emptyHint:
    'Choose a file to cut a ringtone from, or try the sample tune to see how the trimmer works.',
  useSample: 'Try sample',
  sampleName: 'sample-chime.wav',
  opening: 'Opening the audio…',
  makingSample: 'Making the sample…',
  drawing: 'Drawing the waveform…',
  warningTitle: 'Large file',
  removeAudio: 'Remove audio',

  // The stage
  trimPane: 'Trim',
  waveformLabel: (name: string) => `Waveform of ${name}`,
  startHandle: 'Start of the ringtone',
  endHandle: 'End of the ringtone',
  handleValue: (time: string, track: string) => `${time} of ${track}`,
  trackFacts: (length: string, layout: string, kilohertz: string) =>
    `${length} · ${layout} · ${kilohertz} kHz`,
  mono: 'mono',
  stereo: 'stereo',
  channelCount: (count: number) => `${count} channels`,
  secondsOnly: (seconds: string) => `${seconds} s`,
  minutesSeconds: (minutes: number, seconds: string) => `${minutes} min ${seconds} s`,
  handleHelp: 'Drag the two handles, or drag between them to slide the selection.',
  keysHelp: 'Arrow keys move a focused handle by 0.1 s, with Shift by 1 s.',

  // Transport and selection
  play: 'Play selection',
  stop: 'Stop',
  selected: 'Selected',
  start: 'Start',
  end: 'End',
  timeHint: 'Seconds or m:ss',
  lengthGroup: 'Ringtone length',
  lengthChoice: (seconds: number) => `${seconds} s`,
  lengthChoiceLabel: (seconds: number) => `Make the ringtone ${seconds} seconds long`,
  timeNeeded: 'Enter a time.',
  timeFormats: 'Write seconds (12.5) or minutes and seconds (1:05.5).',
  startPastEnd: (length: string) => `The track ends at ${length}.`,
  startAfterEnd: 'The start must come before the end.',
  endPastEnd: (length: string) => `The track ends at ${length}.`,
  endBeforeStart: 'The end must come after the start.',
  longNote: (seconds: number) =>
    `Many phones play only the first 30 to ${seconds} seconds of a ringtone. A shorter cut is sure to be heard whole.`,
  playing: 'Playing the selection.',
  stopped: 'Stopped.',
  noOutput:
    'Nothing can be heard: this device is giving the browser no sound output. The ringtone can still be made and saved.',
  noPlayback:
    'This browser cannot play a preview. The ringtone can still be made and saved; open it in a current browser to listen first.',
  cannotPreview: 'This browser could not play the selection.',
  cannotPreviewDetail: 'Try a shorter selection. The ringtone can still be made and saved.',
  emptySelection: 'The selection holds no audio. Move the handles apart.',

  // Finishing and saving
  finishPane: 'Finish',
  savePane: 'Save as',
  mp3Help:
    'MP3 plays on almost every phone. Android takes it as a ringtone as it is; an iPhone needs it turned into its own M4R format first.',
  wavHelp: 'Uncompressed 16-bit WAV: exact, and about seven times the size of the MP3.',
  estimate: (size: string, length: string) => `About ${size} for ${length}`,
  make: 'Make ringtone',
  makeAgain: 'Make ringtone again',
  withShortcut: (label: string, keys: string) => `${label} (${keys})`,
  cutting: 'Cutting the selection',
  finishing: 'Applying fades and volume',
  loadingEncoder: 'Loading the MP3 encoder',
  encoding: 'Encoding MP3',
  writingWav: 'Writing WAV',
  resultLabel: 'Your ringtone',
  ready: 'Ringtone ready',
  readyDetail: (length: string, kind: string) => `${length} · ${kind}`,
  mp3Kind: (kbps: number) => `MP3 ${kbps} kbps`,
  wavKind: 'WAV 16-bit',
  staleNote: 'Made with your earlier selection or settings.',
  announceReady: (name: string) => `${name} is ready to save.`,
});
