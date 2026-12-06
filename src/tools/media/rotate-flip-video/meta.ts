import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'rotate-flip-video',
  category: 'media',
  title: 'Rotate & Flip Video',
  description:
    'Turn a sideways or upside-down video by 90, 180 or 270 degrees in seconds without re-encoding, or mirror it.',
  intro:
    'A phone video that plays on its side, a clip filmed upside down, a selfie recording that reads backwards: drop it here, choose the turn or the mirror, and save the corrected video.\n\nTurning an MP4 or MOV is instant and lossless: the picture is copied untouched and the new rotation is written into the file’s rotation setting, which players, phones and browsers follow. Mirroring, or turning the pixels themselves for the rare player that ignores the setting, re-encodes the picture with your browser’s own video encoder. Nothing is uploaded.',
  keywords: [
    'rotate mp4',
    'turn video',
    'sideways video',
    'upside down video',
    'mirror video',
    'flip horizontally',
    'fix video orientation',
    'rotate mov',
    'portrait landscape',
  ],
  related: [
    'media/trim-video',
    'media/mute-video',
    'media/crop-video',
    'media/resize-video',
    'media/video-metadata',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The video’s index is read to find how it is shown now: many phones store the picture sideways and record a rotation for players to apply.',
    'Rotating with the setting adds your turn to that rotation and copies every picture and sound sample unchanged into a new MP4.',
    'Flipping, or turning the pixels, decodes each frame, draws it turned or mirrored, and encodes it again with your browser’s WebCodecs encoder; the sound is copied when it can be.',
  ],
  faq: [
    {
      q: 'Does rotating lose quality?',
      a: 'Not with the rotation setting, which is the default for MP4 and MOV: the picture is copied, so it is identical, and only the rotation changes. Flipping and turning the pixels re-encode the picture at a bit rate close to the original’s, which loses a little detail.',
    },
    {
      q: 'Why does my video still look sideways somewhere?',
      a: 'A few older players and some websites ignore the rotation setting. For those, choose “Turning the picture”, which writes the turn into the pixels themselves.',
    },
    {
      q: 'Which browsers can flip a video?',
      a: 'Flipping needs WebCodecs: current Chrome, Edge and Safari, and Firefox on computers. Rotating MP4 and MOV files with the setting works in every current browser.',
    },
    {
      q: 'How large a video can I use?',
      a: 'Files up to 1 GB. The new file is assembled in your browser’s memory, so on a phone a few hundred megabytes is the safer limit.',
    },
    {
      q: 'Is my video uploaded?',
      a: 'No. It is read, turned and written by your own browser, and nothing leaves your device. Subtitles, chapters and tags such as the recording place are not copied into the new file.',
    },
  ],
  accepts: {
    kinds: ['video/*'],
    action: 'Rotate or flip',
    intent: 'edit',
    relevance: 50,
  },
  produces: { kinds: ['video/mp4', 'video/webm'] },
  limits: { maxInputBytes: 1024 * 1024 * 1024, warnBytes: 300 * 1024 * 1024 },
});
