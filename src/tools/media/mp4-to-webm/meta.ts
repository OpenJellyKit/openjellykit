import { defineTool } from '@/lib/tool';

/*
 * A preset: renders media/video-converter set to WebM (VP9) for compact open-format web videos.
 */
export default defineTool({
  slug: 'mp4-to-webm',
  category: 'media',
  title: 'MP4 to WebM Converter',
  description:
    'Convert MP4 videos into compact WebM (VP9 or VP8) files for the web using your browser’s local WebCodecs encoder, with zero uploads.',
  intro:
    'WebM with VP9 delivers smaller files for HTML5 video tags, documentation demos and open-format web publishing. Drop an MP4 clip here to encode it to VP9 (or switch to VP8 for broader compatibility) directly inside your browser.\n\nBefore writing anything, the tool checks which WebM codecs your browser can encode and estimates the output size. Your video is never uploaded to a server.',
  keywords: [
    'convert mp4 to webm',
    'mp4 to vp9',
    'mp4 to vp8',
    '.mp4 to .webm',
    'html5 webm converter',
    'video to webm',
    'change mp4 to webm',
  ],
  faq: [
    {
      q: 'Should I choose VP9 or VP8?',
      a: 'VP9 is selected by default because it keeps sharper detail at smaller file sizes and plays in every current browser. Switch to VP8 only if you need compatibility with older WebM players or if this browser offers VP8 but not VP9.',
    },
    {
      q: 'Why is WebM unavailable in some browsers?',
      a: 'Encoding WebM locally relies on WebCodecs VP9 or VP8 encoders, which Chrome, Edge and Firefox ship on most platforms while some Safari versions do not. The tool checks your browser and tells you clearly before you start.',
    },
    {
      q: 'Is audio kept in the WebM file?',
      a: 'Yes. Audio is encoded to Opus (or copied if already Opus), which is the standard soundtrack codec for WebM.',
    },
  ],
  accepts: {
    kinds: ['video/mp4'],
    maxFiles: 1,
    action: 'Convert to WebM',
    intent: 'convert',
    relevance: 68,
  },
  produces: { kinds: ['video/webm'] },
  preset: { of: 'media/video-converter', values: { format: 'webm', webmCodec: 'vp9' } },
});
