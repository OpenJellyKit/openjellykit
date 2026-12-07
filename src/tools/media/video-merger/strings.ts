import { formatBytes } from '@/lib/format';
import { defineStrings, plural } from '@/lib/strings';

const count = (value: number) => value.toLocaleString('en-US');
const list = (items: string[]) =>
  new Intl.ListFormat('en', { style: 'long', type: 'conjunction' }).format(items);

export const s = defineStrings('media/video-merger', {
  // Options
  size: 'Size',
  sizeFirst: 'Match first clip',
  sizeLargest: 'Fit largest',
  size1080: '1080p',
  size720: '720p',
  sizeHelp:
    'The picture size of the joined video. It only matters when clips differ in size, or when you want another size than theirs: any other size re-encodes.',
  framing: 'Framing',
  framingFit: 'Fit with black bars',
  framingFill: 'Fill frame',
  framingHelp:
    'For a clip whose shape differs from the output: show it whole between black bars, or fill the frame and lose its edges.',
  audio: 'Audio',
  audioKeep: 'Keep audio',
  audioDrop: 'Remove audio',
  format: 'Format',
  formatAuto: 'Auto (MP4)',
  formatMp4: 'MP4',
  formatWebm: 'WebM',
  formatHelp: 'MP4 plays almost everywhere. WebM always re-encodes the clips.',

  // Adding clips
  dropTitle: 'Drop videos to join, or choose files',
  dropHint:
    'MP4, MOV, WebM and more. Clips that match are joined without re-encoding. Nothing is uploaded.',
  addMore: 'Add more clips',
  trySample: 'Try sample clips',
  sampleNote:
    'No clips to hand? Two short sample clips are made on your device, so you can try a join at once.',
  makingSample: 'Making two sample clips',
  opening: 'Opening the clips',
  // Drawn into the sample clips and used for their file names.
  sampleCaption: (clip: number) => `Sample clip ${clip}`,
  sampleFileName: (clip: number) => `sample-clip-${clip}.mp4`,
  sampleNeedsEncoder:
    'This browser has no video encoder, so it cannot make the sample clips. Add two clips of your own to try a join.',
  refusedTitle: (files: number) =>
    plural(files, { one: '1 file was not added', other: `${count(files)} files were not added` }),
  needMore: 'Add at least one more clip to join.',

  // The list
  clipsTitle: (clips: number) =>
    plural(clips, { one: '1 clip, in order', other: `${count(clips)} clips, in order` }),
  clear: 'Clear',
  position: (index: number) => `${count(index)}.`,
  moveUp: (name: string) => `Move ${name} up`,
  moveDown: (name: string) => `Move ${name} down`,
  remove: (name: string) => `Remove ${name}`,
  moved: (name: string, place: number, total: number) =>
    `${name} is now clip ${count(place)} of ${count(total)}.`,
  reading: 'Reading the clip',
  removeUnread: 'Remove the clips that could not be read to join the rest.',
  resolution: (width: number, height: number) => `${count(width)} × ${count(height)}`,
  codecAvc: 'H.264',
  codecHevc: 'HEVC',
  codecAv1: 'AV1',
  codecVp9: 'VP9',
  codecVp8: 'VP8',
  codecOther: 'Other codec',
  soundAac: 'AAC',
  soundOpus: 'Opus',
  soundMp3: 'MP3',
  soundOther: 'Sound',
  noSound: 'No sound',
  hasSound: (codec: string, channels: number) =>
    channels === 1
      ? `${codec} mono`
      : channels === 2
        ? `${codec} stereo`
        : `${codec} ${count(channels)} channels`,
  rotated: 'Rotated',

  // The summary
  settingsTitle: 'Join',
  totalClips: 'Total clips',
  totalDuration: 'Total duration',
  outputResolution: 'Output resolution',
  mode: 'Mode',
  modeCopy: 'Lossless copy',
  modeEncode: 'Re-encode',
  modeHybrid: 'Lossless picture',
  modeCopyHint: 'No quality lost',
  modeHybridHint: 'Only the sound is re-encoded',
  modeEncodeHint: (format: string) => `Encoded by your browser as ${format}`,
  formatLabel: (container: 'mp4' | 'webm', codec: string) =>
    `${container === 'mp4' ? 'MP4' : 'WebM'} (${codec})`,
  estimate: 'File size',
  estimateHint: 'An estimate',
  checking: 'Checking how these clips can be joined',
  whyCopy:
    'Lossless copy: these clips share one codec, picture size, rotation and encoder settings, so their frames are copied into one file exactly as they are. Nothing is re-encoded, and this works in every browser.',
  whyCopyPicture:
    'The picture is copied exactly as it is: these clips share one codec, picture size, rotation and encoder settings, so no frame is re-encoded.',
  whyEncode: (reasons: string[]) => `Re-encoding is needed because ${list(reasons)}.`,
  encodeMeans: (width: number, height: number) =>
    `Each clip is decoded, drawn at ${count(width)} × ${count(height)} and encoded again as one video by your browser, which takes longer and depends on its encoder for quality.`,
  whyNotMp4: (clip: number) => `clip ${count(clip)} is not an MP4 or MOV file`,
  whyFragmented: (clip: number) =>
    `clip ${count(clip)} is a fragmented MP4 (a streaming recording)`,
  whyCodec: (clip: number) =>
    `clip ${count(clip)} uses a video codec that cannot be copied into an MP4 here`,
  whyUnclean: (clip: number) =>
    `clip ${count(clip)} was trimmed so that some of its frames are hidden, or does not start on a full keyframe`,
  whyCodecs: 'the clips use different video codecs',
  whySizes: 'the clips have different picture sizes',
  whyRotations: 'the clips are rotated differently',
  whySettings: 'the clips were encoded with different settings',
  whySizeAsked: 'the size you chose is not the clips’ own',
  whyWebmAsked: 'WebM was chosen, and clips can only be copied into an MP4',
  letterboxed: 'A clip of another shape is shown whole, centred between black bars.',
  cropped: 'A clip of another shape fills the frame; its edges are cut off evenly.',
  soundCopied: 'The sound is copied as it is.',
  soundOnlyEncoded: (reasons: string[]) =>
    `Only the sound is re-encoded, because ${list(reasons)}.`,
  soundEncoded: 'The sound is re-encoded as one track.',
  soundSilence: 'Clips without sound get silence, so the others stay in sync.',
  whySoundMissing: 'some clips have no sound (they get silence, so the others stay in sync)',
  whySoundCodec: 'a clip’s sound is in a format an MP4 cannot take as it is',
  whySoundDiffers: 'the clips’ sound differs in codec, sample rate or channels',
  whySoundShort: 'a clip’s sound is shorter than its picture, and silence fills the gap',
  soundRemoved: 'The sound is removed.',
  soundNone: 'None of these clips has sound.',
  soundLost:
    'This browser cannot encode sound here, so the joined video is silent. The picture is unaffected.',
  soundGaps:
    'A clip’s sound is shorter than its picture, and this browser cannot encode silence to fill the gap: in some players the sound after it may start slightly early.',
  opusInMp4: 'This browser has no AAC encoder, so the sound in the MP4 is Opus.',
  webmInstead: 'This browser cannot write MP4 here, so the video is saved as WebM.',
  mp4Instead: 'This browser cannot write WebM here, so the video is saved as MP4.',
  slow: 'This browser reads some of these clips by playing them, which takes about as long as they last.',

  // What stands in the way of a join, said for a set of clips.
  cannotReencode:
    'These clips differ, so joining them means re-encoding, which this browser cannot do.',
  cannotReencodeDetail:
    'Re-encoding needs WebCodecs, which current Chrome, Edge and Safari have, and Firefox on computers. Clips that match (one codec, picture size, rotation and the same encoder settings, as clips from one camera or one export have) are joined in every browser, because they are copied, not re-encoded.',
  encoderFailedDetail:
    'Its video encoder accepted the settings but failed a short test encode, so nothing was started. Clips that match (one codec, picture size, rotation and the same encoder settings) are still joined here, because they are copied, not re-encoded.',
  cannotEncodeSize: (width: number, height: number) =>
    `This browser cannot encode video of ${count(width)} × ${count(height)} pixels.`,
  smallerSizeDetail: 'Choose a smaller size, such as 720p, or try another browser.',
  cannotDecodeClip: (clip: number) =>
    `This browser cannot read the picture in clip ${count(clip)}.`,
  cannotDecodeDetail:
    'Its video codec may be one this browser lacks, such as HEVC or AV1. The same clip may work in another browser, or once converted to MP4 (H.264).',
  noPictureClip: (clip: number) => `Clip ${count(clip)} has no video track.`,
  unreadableClip: (clip: number) =>
    `Clip ${count(clip)} does not say how long it is, so it cannot be joined.`,
  tooLarge: (megabytes: number) =>
    `The joined video would be larger than about ${count(megabytes)} MB, the most this browser can assemble here.`,
  tooLargeDetail: 'Join fewer or shorter clips, or choose a smaller size.',

  // Joining
  join: 'Join clips',
  cancel: 'Cancel',
  preparing: 'Checking what this browser can encode',
  joiningClip: (clip: number, total: number) => `Joining clip ${count(clip)} of ${count(total)}…`,
  finishing: 'Finishing the file',
  percent: (value: number) => `${count(value)}%`,

  // The result
  result: 'Result',
  done: (length: string, bytes: number, width: number, height: number) =>
    `Ready: ${length}, ${formatBytes(bytes)}, ${count(width)} × ${count(height)}.`,
  resultAlt: 'The merged video',
  download: 'Download merged video',
  // The saved file's name, without its extension.
  outputBase: 'merged-video',
});
