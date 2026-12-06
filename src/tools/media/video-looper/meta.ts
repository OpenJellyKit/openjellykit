import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'video-looper',
  category: 'media',
  title: 'Video Looper and Boomerang Maker',
  description:
    'Repeat a video clip up to 50 times, or make a boomerang that plays forwards then backwards. Fast-cut repeats of MP4 and MOV clips are copied losslessly.',
  intro:
    'Turn a few seconds of waves, a cat’s double take or a product spin into a loop you can post or put on a screen. Choose the part to loop and how many times, and see the new length before you save.\n\nA fast-cut repeat of an MP4 or MOV is assembled from the original frames without re-encoding, so it looks exactly like the source. A boomerang plays the clip forwards, then backwards, and is re-encoded by your browser. Nothing is uploaded.',
  keywords: [
    'loop video',
    'repeat video',
    'reverse loop',
    'ping pong',
    'video loop maker',
    'play video twice',
    'forward and backward',
  ],
  related: [
    'media/trim-video',
    'media/video-speed-changer',
    'media/video-to-gif',
    'media/compress-video',
    'media/video-volume-booster',
    'media/add-text-to-video',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'A repeat copies the clip’s compressed frames once for each play, shifting their times so each play starts where the one before ended. Nothing is decoded, so it is fast and lossless. A fast cut starts on the keyframe at or before your start; an exact cut re-encodes the clip once and writes it again for each play.',
    'The sound of a repeat is copied too, packet by packet; each play takes the packets that fall inside it, so the sound never drifts from the picture.',
    'A boomerang decodes the clip, writes it forwards, then writes its frames again from last to first. The turning frame and the first frame are not shown twice, so it loops smoothly. Its sound is played backwards too where the browser can encode sound.',
  ],
  faq: [
    {
      q: 'Why does a fast repeat start a little before my start time?',
      a: 'Copied video can only start on a keyframe, a full picture stored every second or few. The tool shows the real start before you save. Choose Exact to start on the frame you chose; the clip is then re-encoded once.',
    },
    {
      q: 'How long can a boomerang be?',
      a: 'Up to 60 seconds of video. Its frames are held in memory to be played backwards, so pictures larger than 1280 pixels on the long side are made smaller, and videos with keyframes very far apart are refused with a message. Choose a shorter part if it is.',
    },
    {
      q: 'Which browsers can make a boomerang?',
      a: 'It needs WebCodecs to decode and encode video, as in current Chrome, Edge, Safari and Firefox on computers, and an MP4 or MOV file. A repeat of an MP4 or MOV with a fast cut works in every browser, because nothing is decoded.',
    },
    {
      q: 'How long can the result be?',
      a: 'Up to an hour and about 512 MB, because the loop is assembled in memory before you save it. The tool says before saving if a choice would pass either.',
    },
    {
      q: 'Is my video uploaded?',
      a: 'No. Your browser reads and writes it, and nothing leaves your device.',
    },
  ],
  accepts: {
    kinds: ['video/*'],
    maxFiles: 1,
    action: 'Make loop',
    intent: 'edit',
    relevance: 30,
  },
  produces: { kinds: ['video/mp4', 'video/webm'] },
  limits: { maxInputBytes: 1024 * 1024 * 1024, warnBytes: 300 * 1024 * 1024 },
});
