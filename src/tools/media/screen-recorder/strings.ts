import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('media/screen-recorder', {
  systemAudio: 'Tab or system audio',
  systemAudioHelp:
    'Chrome and Edge offer to share the sound of a tab (or, on Windows, the whole system). Other browsers record no screen sound.',
  microphone: 'Microphone',
  microphoneHelp: 'Records your voice too, mixed with any screen sound.',

  screenPane: 'Screen',
  start: 'Choose what to record',
  starting: 'Waiting for your choice…',
  idleTitle: 'Ready when you are',
  idleText:
    'The browser will ask which screen, window or tab to record. Recording starts as soon as you choose.',
  recordingNow: 'Recording',
  pausedNow: 'Paused',
  recordingWhat: (what: string) => `Recording ${what}`,
  pausedWhat: (what: string) => `Paused: ${what}`,
  surfaceMonitor: 'your screen',
  surfaceWindow: 'a window',
  surfaceTab: 'a browser tab',
  surfaceUnknown: 'what you shared',
  elapsedOf: (elapsed: string, cap: string) => `${elapsed} of ${cap} at most`,
  pause: 'Pause',
  resume: 'Resume',
  stop: 'Stop recording',
  cannotPause: 'This browser cannot pause a recording; stop and record again instead.',
  stopHint:
    'You can also stop with the browser’s own Stop sharing button. Switching to another tab or app does not stop the recording.',

  soundBoth: 'Sound: screen and microphone',
  soundScreen: 'Sound: screen only',
  soundMicrophone: 'Sound: microphone only',
  soundNone: 'No sound',
  noScreenSound:
    'No screen sound is being recorded. In Chrome and Edge, tick the option to share audio when you choose what to share; other browsers do not offer it.',
  microphoneFailed: (reason: string) => `Recording without the microphone. ${reason}`,

  resultPane: 'Recording',
  emptyTitle: 'Nothing recorded yet',
  emptyText: 'Your recording appears here to play back and download.',
  playerLabel: 'Play back the recording',
  recorded: (length: string) => `Recorded ${length}.`,
  length: 'Length',
  size: 'Size',
  format: 'Format',
  download: (extension: string) => `Download .${extension}`,
  // The result bar under the player. Its name tells it apart from the pane it sits in.
  resultBar: 'Save or share the recording',
  recordingReady: 'Recording ready',
  discard: 'Discard',
  formatHelp:
    'The format is what this browser records: WebM in Chrome, Edge and Firefox, MP4 in Safari.',

  stoppedAtTime: 'Recording stopped at the 60-minute limit. Everything up to that point is kept.',
  stoppedAtSize: 'Recording stopped at the 1 GB limit. Everything up to that point is kept.',
  stoppedBySharing:
    'Sharing was stopped, so the recording ended. Everything up to that point is kept.',

  privacy:
    'Recording happens in this tab only. Nothing is uploaded, and the recording is lost when you close or reload the page, so download what you want to keep.',
});
