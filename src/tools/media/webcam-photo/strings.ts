import { defineStrings } from '@/lib/strings';

/** Every word this tool shows. Use them as s.<key>; lint rejects text written anywhere else. */
export const s = defineStrings('media/webcam-photo', {
  resolution: 'Resolution',
  best: 'Best the camera has',
  res1080: '1080p (1920 × 1080)',
  res720: '720p (1280 × 720)',
  res480: '480p (640 × 480)',
  resolutionHelp: 'The camera picks the nearest size it supports.',
  mirror: 'Mirror the preview',
  mirrorHelp: 'Shows you as in a mirror. Saved photos are not flipped unless you also choose that.',
  saveMirrored: 'Save photos mirrored',
  saveMirroredHelp: 'Flips the saved photo left to right, as the mirrored preview shows it.',
  countdown: 'Countdown',
  noCountdown: 'None',
  seconds: (n: number) => `${n} s`,
  format: 'Save as',
  quality: 'JPEG quality',

  camera: 'Camera',
  defaultCamera: 'Default camera',
  cameraPane: 'Camera',
  turnOn: 'Turn on camera',
  turnOff: 'Turn off camera',
  starting: 'Asking for the camera…',
  offTitle: 'The camera is off',
  offText: 'Turn it on to see a live preview. The browser will ask for permission the first time.',
  previewLabel: 'Live camera preview',
  switchCamera: 'Switch camera',
  takePhoto: 'Take photo',
  cancel: 'Cancel',
  countingDown: (n: number) => `Taking the photo in ${n}…`,
  frameSize: (width: number, height: number) => `${width} × ${height} pixels`,
  noFrame: 'The camera has not sent a picture yet. Wait a moment and try again.',
  cameraEnded: 'The camera stopped. It may have been unplugged or taken by another app.',

  photosPane: 'Photos',
  emptyTitle: 'No photos yet',
  emptyText: 'Photos you take appear here to download.',
  photoAlt: (n: number, width: number, height: number) => `Photo ${n}, ${width} × ${height} pixels`,
  photoCaption: (width: number, height: number, size: string) => `${width} × ${height} · ${size}`,
  delete: (name: string) => `Delete ${name}`,
  downloadAll: 'Download all as zip',
  deleteAll: 'Delete all',
  taken: (n: number) => `Photo ${n} taken.`,
  full: (max: number) =>
    `You have ${max} photos, the most this tool keeps at once. Download or delete some to take more.`,
  scaledDown:
    'The camera frame was larger than this browser can draw, so the photo was scaled down.',

  privacy:
    'The camera picture stays in this tab. Nothing is uploaded, and photos are lost when you close or reload the page, so download the ones you want to keep.',
});
