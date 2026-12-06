import { formatBytes, formatDuration } from '@/lib/format';
import { defineStrings } from '@/lib/strings';

type Note =
  'container-changed' | 'vp8' | 'real-time' | 'sound-dropped' | 'size-rounded' | 'no-duration';

export const s = defineStrings('media/audiogram-video-maker', {
  dropTitle: 'Drop an audio clip here, and a cover image if you like',
  dropHint: 'MP3, M4A, WAV, OGG or FLAC sound up to 5 minutes; a JPEG, PNG or WebP cover.',
  addMore: 'Change the audio or the cover',
  inputs: 'Audio and cover',
  audio: 'Audio',
  noAudio: 'No audio yet: drop the clip the video is for.',
  removeAudio: 'Remove the audio',
  cover: 'Cover image',
  noCover: 'No cover image: the title and waveform fill the frame.',
  removeCover: 'Remove the cover image',
  coverAlt: (name: string) => `Cover image ${name}`,
  reading: 'Reading the audio…',
  audioFacts: (name: string, seconds: number) => `${name} (${formatDuration(seconds)})`,
  extraFiles: 'Only one audio clip and one cover image are used: the last of each you dropped.',
  settings: 'Settings',
  title: 'Title',
  titlePlaceholder: 'Episode 12: Listening to the city',
  caption: 'Caption',
  captionPlaceholder: 'A line under the title, shown all the way through',
  timedCaptions: 'Timed captions (SRT or WebVTT)',
  timedCaptionsHelp: 'Paste subtitles to show each line while it is spoken. Leave empty for none.',
  style: 'Waveform',
  styleWhole: 'Whole clip',
  styleMoving: 'Moving',
  showTime: 'Show the time',
  backgroundColor: 'Background',
  waveColor: 'Waveform',
  textColor: 'Text',
  size: 'Video size',
  square1080: 'Square 1080 × 1080',
  portrait1080: 'Portrait 1080 × 1920',
  landscape1080: 'Landscape 1920 × 1080',
  landscape720: 'Landscape 1280 × 720',
  frameRate: 'Frame rate',
  format: 'Format',
  mp4: 'MP4',
  webm: 'WebM',
  quality: 'Quality',
  small: 'Smaller file',
  standard: 'Standard',
  high: 'Higher',
  preview: 'Preview',
  previewAlt: (seconds: number) => `A frame of the video at ${formatDuration(seconds)}`,
  previewEmpty: 'Add an audio clip to see a frame of the video here.',
  length: 'Length',
  frames: 'Frames',
  cues: 'Timed captions',
  largest: 'Largest likely size',
  largestHint: 'A still picture with a moving waveform usually comes out much smaller.',
  clock: (elapsed: number, total: number) =>
    `${formatDuration(elapsed)} / ${formatDuration(total)}`,
  make: 'Make video',
  cancel: 'Cancel',
  checking: 'Checking what this browser can encode…',
  encoding: 'Encoding the video…',
  recording: (seconds: number) =>
    `Recording in real time: this takes ${formatDuration(seconds)}. Keep this tab in front.`,
  realTimeAhead: (seconds: number) =>
    `This browser has no video encoder a page can use, so the video is recorded as it plays: it takes ${formatDuration(seconds)}.`,
  realTimeForSound: (seconds: number) =>
    `This browser cannot encode the picture and the sound together in either format, so the video is recorded as it plays, with the sound: it takes ${formatDuration(seconds)}.`,
  result: 'Result',
  done: (bytes: number, seconds: number) =>
    `Done: ${formatBytes(bytes)}, ${formatDuration(seconds)}.`,
  download: 'Download video',
  resultAlt: 'The video that was made',
  needAudio: 'Add an audio clip: the video is made from its sound.',
  tooLong: (minutes: number) =>
    `This clip is longer than ${minutes} minutes, the most this tool takes: trim it first.`,
  tooLongDetail:
    'Every frame is encoded in this browser and the sound and the video are held in its memory.',
  silentClip: 'This clip is silent all the way through, so there is no waveform to show.',
  unreadableCover: (name: string) => `This cover image could not be read: ${name}.`,
  badTime: (line: number, text: string) =>
    `Timed captions, line ${line}: “${text}” is not a time range such as 00:00:01,000 --> 00:00:04,000.`,
  endBeforeStart: (line: number) =>
    `Timed captions, line ${line}: the caption ends before it starts.`,
  noTimeLine: (line: number) =>
    `Timed captions, line ${line}: this caption has no time range above its text.`,
  noCues: 'No captions were found in the timed captions: each needs a time range and some text.',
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
