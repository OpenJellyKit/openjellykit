import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'compress-video',
  category: 'media',
  title: 'Compress Video',
  description:
    'Make a video file smaller with a simple preset or a target size in MB, with an estimate before you start.',
  intro:
    'Phone videos are huge, and chat apps, email and upload forms all have limits. Drop a video, choose Smaller, Balanced or Better quality, or type the size it must fit in, and see the estimated size before anything is encoded.\n\nYou can also cap the picture at 1080p, 720p, 480p or 360p and the frame rate at 30, 24 or 15 fps, which saves the most. If the result comes out no smaller than your original, the tool says so and offers the original instead. Everything is done by your browser’s own video encoder; nothing is uploaded.',
  keywords: [
    'reduce video size',
    'shrink video',
    'smaller mp4',
    'video size reducer',
    'fit under limit',
    'email video',
    'lower bitrate',
    'target file size',
    'discord video',
    'make video smaller',
  ],
  related: [
    'media/resize-video',
    'media/trim-video',
    'media/video-converter',
    'media/mute-video',
    'media/crop-video',
    'media/video-metadata',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The video’s index is read for its size, length, frame rate and bit rates, so the estimate is worked out before anything is encoded.',
    'A preset gives the picture a share of its present bit rate, capped by a bits-per-pixel ceiling; a target size gives it what is left after the sound and the file’s own overhead, with a small margin because encoders overshoot.',
    'Each frame is decoded, scaled if you capped the size, and encoded again with your browser’s WebCodecs encoder; frames are left out only to reach a lower frame rate you chose. The sound is copied when it can be.',
  ],
  faq: [
    {
      q: 'How much smaller will my video get?',
      a: 'It depends on how it was recorded. Phone videos often shrink to a third or less on Balanced; a video that was already compressed tightly may hardly shrink. The estimate before you start is worked out from the bit rate the encoder will be given; the real size is shown afterwards.',
    },
    {
      q: 'Will it hit my target size exactly?',
      a: 'Close to it, usually just under: the encoder is given a bit rate 5% below what the size allows, because encoders overshoot a little. A very small target for a long video gives a blocky picture, and the tool warns you before you start.',
    },
    {
      q: 'What if the result is bigger than the original?',
      a: 'That can happen with a video that was already compressed tightly. The tool tells you, and offers the original file to download, with the larger one available only if you ask for it.',
    },
    {
      q: 'Which browsers can compress video?',
      a: 'It needs a browser with video encoders (WebCodecs): current Chrome, Edge and Safari, and Firefox on computers. Other browsers say so instead of producing a file. Files other than MP4 and MOV are read by playing them, which is slower.',
    },
    {
      q: 'How large a video can I use, and is it uploaded?',
      a: 'Files up to 2 GB; the new file is assembled in your browser’s memory, so on a phone a few hundred megabytes is the safer limit. Nothing is uploaded: your browser does all the work.',
    },
  ],
  accepts: {
    kinds: ['video/*'],
    maxFiles: 1,
    action: 'Compress',
    intent: 'compress',
    relevance: 90,
    boostWhen: ['large'],
  },
  produces: { kinds: ['video/mp4', 'video/webm'] },
  limits: { maxInputBytes: 2 * 1024 * 1024 * 1024, warnBytes: 500 * 1024 * 1024 },
});
