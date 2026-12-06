import { defineTool } from '@/lib/tool';

/*
 * A preset of media/extract-audio-from-video pre-configured to write MP3 at 192 kbps.
 * Keeps trim, fade in/out, mono mix and bitrate controls ready on the page.
 */
export default defineTool({
  slug: 'video-to-mp3',
  category: 'media',
  title: 'Video to MP3 Converter',
  description:
    'Pull the soundtrack out of MP4, MOV or WebM videos as a 192 kbps MP3 right in your browser. Trim start and end times, add fades or mix to mono.',
  intro:
    'Need just the audio from a recorded lecture, concert clip, podcast video or screen capture? Drop an MP4, MOV or WebM file here to extract its soundtrack straight into a lightweight 192 kbps MP3 ready for any music player or phone.\n\nBefore saving, you can trim to a specific start and end time, add smooth fade-ins or fade-outs, mix to mono for smaller speech files, or pick any bitrate from 128 to 320 kbps. Everything runs locally in your browser with LAME — no video uploads, no wait queues.',
  keywords: [
    'mp4 to mp3',
    'mov to mp3',
    'webm to mp3',
    'convert video to mp3',
    'extract mp3 from video',
    'video to audio mp3',
    'rip mp3 from mp4',
    'movie to mp3',
  ],
  faq: [
    {
      q: 'Which video formats can be turned into MP3?',
      a: 'Any video whose audio track your browser can play: MP4 and MOV with AAC or MP3 audio work in every modern browser, and WebM works in Chrome, Edge, Firefox and Safari 17 or later.',
    },
    {
      q: 'Can I extract only part of a video as an MP3?',
      a: 'Yes. Enter a start time, an end time or both (such as 0:30 to 2:15), and optionally add a fade in or fade out so the clip begins and ends cleanly.',
    },
    {
      q: 'Which MP3 bitrate should I choose?',
      a: '192 kbps is selected by default and fits music and general videos well. Choose 128 kbps (optionally with Mono) for lectures or interviews, or 256–320 kbps for music clips.',
    },
    {
      q: 'Can I get an uncompressed WAV instead of MP3?',
      a: 'Yes. Switch Save as from MP3 to WAV 16-bit, 24-bit or 32-bit float whenever you want an uncompressed soundtrack for editing.',
    },
    {
      q: 'How long a video can I convert?',
      a: 'Because the decoded soundtrack is held in browser memory before encoding, videos up to about 23 minutes of 48 kHz stereo (longer in mono) and files up to 1 GB are supported.',
    },
  ],
  accepts: {
    kinds: ['video/*'],
    action: 'Convert to MP3',
    intent: 'convert',
    relevance: 72,
  },
  produces: { kinds: ['audio/mpeg'] },
  preset: { of: 'media/extract-audio-from-video', values: { format: 'mp3', bitrate: '192' } },
});
