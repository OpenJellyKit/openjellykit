import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'video-merger',
  category: 'media',
  title: 'Merge Videos',
  description:
    'Join two or more video clips into one MP4 or WebM in the order you choose. Clips that match are copied without re-encoding, so nothing is lost.',
  intro:
    'Put the takes of a recording back together, stitch phone clips into one video to send, or add an intro in front of a screen capture. Add the clips, move them into order, and see how long the result will be, how large its picture is and whether anything has to be re-encoded before you start.\n\nClips that share a codec, picture size, rotation and encoder settings, as clips from one camera or one export do, are joined by copying their frames and sound into a new MP4: no quality is lost and it takes seconds. Clips that differ are decoded, drawn onto one picture size and encoded again by your browser. Nothing is uploaded either way.',
  keywords: [
    'join videos',
    'combine videos',
    'video merger',
    'video joiner',
    'concatenate videos',
    'stitch clips together',
    'join mp4',
    'merge mp4 files',
    'combine clips',
    'append video',
    'put videos together',
    'merge mov',
  ],
  related: [
    'media/trim-video',
    'media/compress-video',
    'media/video-converter',
    'media/resize-video',
    'media/mute-video',
    'media/audio-joiner',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Each clip’s index is read to find its codec, picture size, rotation, length and decoder settings. Only the index is read at this point, so even large clips list at once.',
    'When every clip is an MP4 or MOV with the same codec, coded size, rotation and decoder configuration, and each starts on a full keyframe, the compressed frames are copied one clip after another with their times moved along. Nothing is decoded, so the picture is exactly the original.',
    'Otherwise each clip is decoded in turn, drawn onto the output size (whole with black bars, or filling the frame), and encoded as one continuous video. Each clip starts on a keyframe, so players can seek to every join.',
    'Sound is copied when every clip’s matches. When it does not, or a clip has none, the sound is re-encoded as one track at a common sample rate, with silence under silent clips, so later clips stay in sync.',
  ],
  faq: [
    {
      q: 'When are my clips joined without re-encoding?',
      a: 'When they are all MP4 or MOV files with the same video codec, picture size, rotation and encoder settings, which is usual for clips recorded one after another on the same phone or camera, or exported from one program with the same settings. The summary says Lossless copy before you start. Choosing a different output size or WebM re-encodes.',
    },
    {
      q: 'Why does it say my clips must be re-encoded?',
      a: 'Compressed video can only be stitched as it is when one decoder setup plays every clip. Clips of different sizes, codecs or rotations, a WebM beside an MP4, or a clip trimmed so that it no longer starts on a keyframe have to be decoded and encoded again. The summary names the reason.',
    },
    {
      q: 'Which browsers can re-encode?',
      a: 'Re-encoding needs WebCodecs, as in current Chrome, Edge and Safari, and Firefox on computers. Which codecs can be read depends on the browser too: HEVC and AV1 clips are not readable everywhere. Matching clips are joined in every browser, because copying needs no codec at all.',
    },
    {
      q: 'What happens when clips have different shapes?',
      a: 'You choose the output size: the first clip’s, the largest clip’s, 1080p or 720p. A clip of another shape is then shown whole, centred between black bars, or scaled to fill the frame with its edges cut off evenly. Clips recorded upright stay upright.',
    },
    {
      q: 'How much can I join?',
      a: 'Up to 20 clips and 1 GB together, because the joined video is assembled in memory before you save it. A phone may run out of memory well before that; join fewer or shorter clips if it does.',
    },
    {
      q: 'Are my videos uploaded?',
      a: 'No. Your browser reads the clips and writes the joined video on your device. Nothing is sent anywhere, and it works without a connection once the page has loaded.',
    },
  ],
  accepts: {
    kinds: ['video/*'],
    minFiles: 2,
    maxFiles: 20,
    action: 'Join clips',
    intent: 'organize',
    relevance: 60,
    prefersMany: true,
  },
  produces: { kinds: ['video/mp4', 'video/webm'] },
  limits: {
    maxInputBytes: 1024 * 1024 * 1024,
    maxTotalBytes: 1024 * 1024 * 1024,
    maxFiles: 20,
    warnBytes: 300 * 1024 * 1024,
  },
});
