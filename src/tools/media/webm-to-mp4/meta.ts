import { defineTool } from '@/lib/tool';

/*
 * A preset: renders media/video-converter set to MP4 (H.264) for turning WebM screen recordings
 * and web clips into universally playable MP4 files.
 */
export default defineTool({
  slug: 'webm-to-mp4',
  category: 'media',
  title: 'WebM to MP4 Converter',
  description:
    'Convert WebM screen recordings and web videos into MP4 (H.264) that opens on phones, editors and slide decks, locally in your browser.',
  intro:
    'Browser screen recorders and web downloads often save clips as WebM, which many video editors, phones and messaging apps refuse to import. Drop your .webm file here to convert it to standard H.264 MP4 right in this tab.\n\nYour browser decodes the WebM clip and encodes it locally with WebCodecs — checking before you start whether H.264 and AAC encoders are available on this device and showing the estimated size. Nothing leaves your computer.',
  keywords: [
    'convert webm to mp4',
    'webm video to mp4',
    'screen recording webm to mp4',
    'webm to h264',
    '.webm to .mp4',
    'change webm to mp4',
    'webm file converter',
  ],
  faq: [
    {
      q: 'Why does converting WebM to MP4 take about as long as the video?',
      a: 'WebM files are read through the browser’s own playback pipeline and re-encoded to H.264 using WebCodecs, so a 30-second clip usually takes roughly 30 seconds on device with no upload queue.',
    },
    {
      q: 'Will the audio stay in sync?',
      a: 'Yes. Audio is decoded alongside the video and re-encoded to AAC (or copied when already Opus in an MP4-compatible track). If a browser lacks an AAC encoder, the page warns you before you convert.',
    },
    {
      q: 'Which browsers support WebM to MP4?',
      a: 'Re-encoding requires WebCodecs with an H.264 encoder: current Chrome, Edge and Safari, plus Firefox on systems that ship H.264 encoding. The page checks your browser automatically before starting.',
    },
    {
      q: 'How large a WebM file can I convert?',
      a: 'Up to 2 GB, assembled in memory on your device. On phones or laptops with limited RAM, a few hundred megabytes is the safest ceiling.',
    },
  ],
  accepts: {
    kinds: ['video/webm'],
    maxFiles: 1,
    action: 'Convert to MP4',
    intent: 'convert',
    relevance: 88,
    bestFor: ['video/webm'],
  },
  produces: { kinds: ['video/mp4'] },
  preset: { of: 'media/video-converter', values: { format: 'mp4', method: 'auto' } },
});
