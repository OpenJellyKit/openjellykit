import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'video-speed-changer',
  category: 'media',
  title: 'Video Speed Changer',
  description:
    'Speed a video up to 4× or slow it to a quarter, with the sound kept at its pitch, shifted like a tape, or removed.',
  intro:
    'Turn a long screen recording into a quick time-lapse, or slow a jump, a pour or a goal down to see it properly. Drop a video, choose the speed from 0.25× to 4×, and see the new length before you save.\n\nYou decide what happens to the sound: stretched so voices keep their natural pitch, played faster or slower like a tape so the pitch moves with the speed, or removed. The picture is re-encoded by your browser’s own video encoder, and nothing is uploaded.',
  keywords: [
    'slow motion',
    'speed up video',
    'slow down video',
    'time lapse',
    'fast forward',
    'playback rate',
    'timelapse',
    '2x',
    'half speed',
  ],
  related: [
    'media/trim-video',
    'media/audio-speed-changer',
    'media/compress-video',
    'media/video-to-gif',
    'media/mute-video',
    'media/video-converter',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Every frame keeps its place in the video but its time is divided by the speed, so at 2× a ten-second clip lasts five seconds. Slowed down, each frame is shown for longer; frames are never repeated.',
    'Sped up past 60 frames a second, frames are left out so that players can keep up.',
    'The sound is decoded and either time-stretched with its pitch kept, resampled so its pitch moves with the speed, or left out, then encoded again. The picture is re-encoded with your browser’s WebCodecs encoder.',
  ],
  faq: [
    {
      q: 'Will slow motion look smooth?',
      a: 'Only as smooth as the video was filmed. Slowing a 30 fps clip to a quarter shows each frame four times as long, about 7 frames a second. Clips filmed in a phone’s slow-motion mode at 120 or 240 fps slow down smoothly.',
    },
    {
      q: 'What happens to voices?',
      a: '“Keep the pitch” stretches the sound so voices sound natural at the new pace, with some echo at extreme speeds. “Pitch follows speed” sounds like a tape: chipmunk voices sped up, deep ones slowed down.',
    },
    {
      q: 'Which browsers can change a video’s speed?',
      a: 'It needs a browser with video encoders (WebCodecs): current Chrome, Edge and Safari, and Firefox on computers. Keeping the sound also needs an audio encoder; where the browser lacks one, the tool says the video will be silent before you save.',
    },
    {
      q: 'How long a video can I use?',
      a: 'Files up to 1 GB. The sound is held whole in memory while it is retimed, so its length is limited to about 20 minutes; remove the sound for a longer video.',
    },
    {
      q: 'Is my video uploaded?',
      a: 'No. Your browser reads, retimes and writes it, and nothing leaves your device.',
    },
  ],
  accepts: {
    kinds: ['video/*'],
    maxFiles: 1,
    action: 'Change speed',
    intent: 'edit',
    relevance: 30,
  },
  produces: { kinds: ['video/mp4', 'video/webm'] },
  limits: { maxInputBytes: 1024 * 1024 * 1024, warnBytes: 300 * 1024 * 1024 },
});
