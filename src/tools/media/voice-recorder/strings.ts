import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('media/voice-recorder', {
  voice: 'Voice clean-up',
  voiceHelp:
    'Echo cancellation, noise suppression and automatic level, as in a call. Turn it off for music.',
  microphone: 'Microphone',
  defaultMicrophone: 'Default microphone',
  microphonePane: 'Microphone',
  turnOn: 'Turn on microphone',
  turnOff: 'Turn off microphone',
  starting: 'Asking for the microphone…',
  offTitle: 'The microphone is off',
  offText:
    'Turn it on to see its level before you record. The browser will ask for permission the first time.',
  inputLevel: 'Input level',
  levelText: (db: string) => `${db} dBFS`,
  silent: 'Silent',
  levelHint:
    'Speak at your usual distance: the bar should reach the middle without touching the end.',
  record: 'Record',
  pause: 'Pause',
  resume: 'Resume',
  stop: 'Stop',
  recordingNow: 'Recording',
  pausedNow: 'Paused',
  readyNow: 'Ready to record',
  elapsedOf: (elapsed: string, cap: string) => `${elapsed} of ${cap} at most`,
  cannotPause: 'This browser cannot pause a recording; stop and record again instead.',

  resultPane: 'Recording',
  emptyTitle: 'Nothing recorded yet',
  emptyText: 'Your recording appears here to play back and download.',
  playerLabel: 'Play back the recording',
  recorded: (length: string) => `Recorded ${length}.`,
  length: 'Length',
  size: 'Size',
  format: 'Format',
  download: (extension: string) => `Download .${extension}`,
  downloadWav: 'Download WAV',
  // The result bar under the player. Its name tells it apart from the pane it sits in.
  resultBar: 'Save or share the recording',
  recordingReady: 'Recording ready',
  saveWav: 'Save as WAV',
  saveMp3: 'Save as MP3',
  wavReady: 'The WAV is ready: open the arrow beside Save.',
  mp3Ready: 'The MP3 is ready: open the arrow beside Save.',
  bothReady: 'The WAV and the MP3 are ready: open the arrow beside Save.',
  convertWav: 'Convert to WAV',
  convertMp3: 'Convert to MP3',
  converting: 'Converting to WAV…',
  convertingMp3: 'Converting to MP3…',
  decodingForMp3: 'Reading the recording',
  encodingMp3: 'Encoding MP3',
  wavTooLong:
    'WAV and MP3 are offered for recordings up to 20 minutes. Save this one in the recorded format.',
  discard: 'Discard',
  formatHelp:
    'The recorded format is what this browser makes: WebM in Chrome, Edge and Firefox, M4A in Safari. WAV opens in almost any audio program. MP3 is small and plays everywhere; the first MP3 fetches its encoder (about 130 KB) from this site.',

  stoppedAtTime: 'Recording stopped at the 60-minute limit. Everything up to that point is kept.',
  stoppedAtSize: 'Recording stopped at the size limit. Everything up to that point is kept.',
  stoppedByDevice:
    'The microphone stopped (it may have been unplugged). Everything up to that point is kept.',
  micEnded: 'The microphone stopped. It may have been unplugged or taken by another app.',

  privacy:
    'Recording happens in this tab only. Nothing is uploaded, and the recording is lost when you close or reload the page, so download what you want to keep.',
});
