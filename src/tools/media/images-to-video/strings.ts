import { formatBytes, formatDuration, pluralize } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

type Note =
  'container-changed' | 'vp8' | 'real-time' | 'sound-dropped' | 'size-rounded' | 'no-duration';

export const s = defineStrings('media/images-to-video', {
  dropTitle: 'Drop images here, and a music file if you like',
  dropHint: 'JPEG, PNG, WebP, GIF or AVIF pictures; MP3, M4A, WAV, OGG or FLAC music.',
  addMore: 'Add more images or music',
  images: 'Images',
  imageCount: (count: number) => pluralize(count, 'image'),
  sortByName: 'Sort by name',
  removeAll: 'Remove all',
  moveUp: (name: string) => `Move ${name} earlier`,
  moveDown: (name: string) => `Move ${name} later`,
  remove: (name: string) => `Remove ${name}`,
  thumbnailAlt: (name: string) => `Preview of ${name}`,
  music: 'Music',
  noMusic: 'No music: the video will be silent. Drop an audio file to add some.',
  removeMusic: 'Remove the music',
  musicReplaced: (name: string) => `Only one music file is used: ${name}.`,
  settings: 'Settings',
  secondsPerImage: 'Seconds per image',
  transition: 'Transition',
  noTransition: 'None (cut)',
  crossFade: 'Cross-fade',
  dip: 'Fade through background',
  slide: 'Slide',
  transitionSeconds: 'Transition length',
  transitionHelp: 'At most half the time each image is shown.',
  fit: 'Fit',
  fitWhole: 'Whole picture',
  fitFill: 'Fill the frame',
  background: 'Background',
  size: 'Video size',
  landscape1080: 'Landscape 1920 × 1080',
  landscape720: 'Landscape 1280 × 720',
  portrait1080: 'Portrait 1080 × 1920',
  square1080: 'Square 1080 × 1080',
  frameRate: 'Frame rate',
  format: 'Format',
  mp4: 'MP4',
  webm: 'WebM',
  quality: 'Quality',
  small: 'Smaller file',
  standard: 'Standard',
  high: 'Higher',
  musicFit: 'Music',
  loop: 'Loop to the end',
  once: 'Play once',
  musicFitHelp: 'Music longer than the slideshow is cut, with a two-second fade-out.',
  length: 'Length',
  frames: 'Frames',
  largest: 'Largest likely size',
  largestHint: 'Pictures that hold still usually come out much smaller.',
  make: 'Make video',
  cancel: 'Cancel',
  checking: 'Checking what this browser can encode…',
  preparing: 'Reading the music…',
  encoding: 'Encoding the video…',
  recording: (seconds: number) =>
    `Recording in real time: this takes ${formatDuration(seconds)}. Keep this tab in front.`,
  result: 'Result',
  done: (bytes: number, seconds: number) =>
    `Done: ${formatBytes(bytes)}, ${formatDuration(seconds)}.`,
  download: 'Download video',
  resultAlt: 'The video that was made',
  unreadable: (name: string) => `This picture could not be read: ${name}.`,
  noImages: 'Add at least one image: music alone does not make a slideshow.',
  tooManyImages: (most: number) => `A slideshow can have at most ${most} images here.`,
  tooLong: (minutes: number) =>
    `A slideshow can be at most ${minutes} minutes long here: use fewer images or fewer seconds each.`,
  orRemoveMusic: 'Or remove the music to make a silent MP4.',
  musicTooLong: (minutes: number) =>
    `This music is longer than ${minutes} minutes, the most this tool takes: trim it first.`,
  musicTooLongDetail:
    'The music is decoded whole in this browser’s memory before it is cut to the slideshow.',
  realTimeAhead: (seconds: number) =>
    `This browser has no video encoder a page can use, so the video is recorded as it plays: it takes ${formatDuration(seconds)}.`,
  realTimeForSound: (seconds: number) =>
    `This browser cannot encode the picture and the music together in either format, so the video is recorded as it plays, with the music: it takes ${formatDuration(seconds)}.`,
  note: (note: Note) =>
    ({
      'container-changed':
        'This browser cannot write video in the format you chose, so the file is in the other one.',
      vp8: 'This browser has no VP9 encoder, so the WebM uses VP8, which plays wherever WebM does.',
      'real-time': 'The video was recorded in real time from the drawn frames.',
      'sound-dropped': 'The video has no sound: this browser could not encode it.',
      'size-rounded': 'The size was made even, which video encoders need.',
      'no-duration':
        'The file’s length could not be written into it, so some players may not show it.',
    })[note],
});
