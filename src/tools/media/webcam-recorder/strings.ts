import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('media/webcam-recorder', {
  resolution: 'Resolution',
  best: 'Best the camera has',
  res1080: '1080p (1920 × 1080)',
  res720: '720p (1280 × 720)',
  res480: '480p (640 × 480)',
  resolutionHelp: 'Higher resolutions make larger files. The camera picks the nearest size it has.',
  sound: 'Record sound',
  soundHelp: 'Records the microphone with the video.',
  mirror: 'Mirror the preview',
  mirrorHelp: 'Only what you see is flipped; the recording is saved the right way round.',

  camera: 'Camera',
  defaultCamera: 'Default camera',
  microphone: 'Microphone',
  defaultMicrophone: 'Default microphone',
  cameraPane: 'Camera',
  turnOn: 'Turn on camera',
  turnOff: 'Turn off camera',
  starting: 'Asking for the camera…',
  offTitle: 'The camera is off',
  offText:
    'Turn it on to see a live preview before you record. The browser will ask for permission the first time.',
  previewLabel: 'Live camera preview',
  record: 'Record',
  pause: 'Pause',
  resume: 'Resume',
  stop: 'Stop',
  recordingNow: 'Recording',
  pausedNow: 'Paused',
  readyNow: 'Ready to record',
  elapsedOf: (elapsed: string, cap: string) => `${elapsed} of ${cap} at most`,
  cannotPause: 'This browser cannot pause a recording; stop and record again instead.',
  frameSize: (width: number, height: number) => `${width} × ${height} pixels`,
  withSound: 'with sound',
  withoutSound: 'no sound',
  frameAndSound: (frame: string, sound: string) => `${frame}, ${sound}`,

  resultPane: 'Recording',
  emptyTitle: 'Nothing recorded yet',
  emptyText: 'Your recording appears here to play back and download.',
  playerLabel: 'Play back the recording',
  recorded: (length: string) => `Recorded ${length}.`,
  length: 'Length',
  size: 'Size',
  format: 'Format',
  download: (extension: string) => `Download .${extension}`,
  discard: 'Discard',
  formatHelp:
    'The format is what this browser records: WebM in Chrome, Edge and Firefox, MP4 in Safari.',

  stoppedAtTime: 'Recording stopped at the 30-minute limit. Everything up to that point is kept.',
  stoppedAtSize: 'Recording stopped at the 500 MB limit. Everything up to that point is kept.',
  stoppedByDevice:
    'The camera or microphone stopped (it may have been unplugged). Everything up to that point is kept.',
  cameraEnded: 'The camera stopped. It may have been unplugged or taken by another app.',

  privacy:
    'Recording happens in this tab only. Nothing is uploaded, and the recording is lost when you close or reload the page, so download what you want to keep.',
});
