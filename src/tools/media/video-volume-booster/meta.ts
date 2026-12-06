import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'video-volume-booster',
  category: 'media',
  title: 'Video Volume Booster',
  description:
    'Make a video louder or quieter by up to 20 dB, with an optional guard against clipping. The picture of an MP4 or MOV is copied untouched.',
  intro:
    'A phone clip where everyone sounds far away, a talk recorded too quietly, a video whose music blasts out: drop it in, choose how many decibels louder or quieter, and save.\n\nOnly the sound is decoded, changed and encoded again; the picture of an MP4 or MOV is copied frame for frame, so it looks exactly as it did. With “Stop before clipping” on, a boost is held back to what fits under the loudest moment, and you are told how much was applied. Everything happens in your browser and nothing is uploaded.',
  keywords: [
    'make video louder',
    'increase video volume',
    'video volume',
    'boost audio',
    'louder video',
    'quieter video',
    'amplify',
    'gain',
    'decibels',
  ],
  related: [
    'media/mute-video',
    'media/trim-video',
    'media/video-speed-changer',
    'media/compress-video',
    'media/video-looper',
    'media/add-text-to-video',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The video’s sound is decoded with your browser’s WebCodecs decoder. Every sample is multiplied by the same factor: +6 dB is about twice the amplitude, -6 dB about half.',
    'With “Stop before clipping” on, the sound is read once to find its loudest sample, and the boost is lowered so that sample stays 1 dB under full scale. Without it, anything pushed past full scale is cut flat and counted.',
    'The changed sound is encoded again, as AAC where the browser has an AAC encoder and as Opus otherwise. The picture of an MP4 or MOV is copied as it is; other files have their picture re-encoded too.',
  ],
  faq: [
    {
      q: 'Why did it apply less than I asked for?',
      a: 'With “Stop before clipping” on, a boost stops where the loudest moment would reach 1 dB under full scale, because anything louder distorts. The tool says how much it applied. Turn the guard off to apply the whole boost, accepting some clipping.',
    },
    {
      q: 'Is the picture changed?',
      a: 'Not for MP4 and MOV files: their video frames are copied byte for byte. Other formats, such as WebM, have their picture re-encoded as well, which loses a little detail; the tool says which will happen before you save.',
    },
    {
      q: 'Which browsers can do it?',
      a: 'It needs WebCodecs with an audio decoder and an audio encoder, as in current Chrome, Edge and Firefox. Where the browser has no AAC encoder, the new sound is saved as Opus inside the MP4. Where it has no audio encoder at all, as in some versions of Safari, the tool says it cannot change the sound before you save.',
    },
    {
      q: 'How large a video can I use?',
      a: 'Files up to 1 GB. A video with no sound track cannot be made louder; the tool says so when you drop it.',
    },
    {
      q: 'Is my video uploaded?',
      a: 'No. Your browser reads, changes and writes it, and nothing leaves your device.',
    },
  ],
  accepts: {
    kinds: ['video/*'],
    maxFiles: 1,
    action: 'Change volume',
    intent: 'edit',
    relevance: 30,
  },
  produces: { kinds: ['video/mp4', 'video/webm'] },
  limits: { maxInputBytes: 1024 * 1024 * 1024, warnBytes: 300 * 1024 * 1024 },
});
