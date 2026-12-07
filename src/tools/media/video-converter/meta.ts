import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'video-converter',
  category: 'media',
  title: 'Video Converter',
  description:
    'Convert MOV, WebM, MKV and other videos to MP4 (H.264) or WebM (VP9 or VP8), with only the formats your browser can encode.',
  intro:
    'An iPhone MOV a website will not take, a WebM screen recording an editor will not open, an MKV a TV will not play: drop the video here and save it as MP4 with H.264, which plays almost everywhere, or as WebM with VP9 or VP8.\n\nWhen the picture is already H.264, as in many MOV files, it is copied into the MP4 untouched: lossless and done in seconds. Otherwise it is re-encoded by your browser’s own video encoder. Browsers differ in what they can encode, so the tool checks yours and shows which formats are available here and why any are not, before you convert. Nothing is uploaded.',
  keywords: [
    'mov to mp4',
    'webm to mp4',
    'mkv to mp4',
    'mp4 to webm',
    'change video format',
    'h264',
    'vp9',
    'transcode',
    'remux',
    'iphone video',
  ],
  related: [
    'media/video-merger',
    'media/compress-video',
    'media/video-metadata',
    'media/trim-video',
    'media/extract-audio-from-video',
    'media/video-to-gif',
    'media/resize-video',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The file’s index is read for its codecs, and this browser is asked, codec by codec, whether it can encode H.264, VP9, VP8, AAC and Opus at this video’s size.',
    'For MP4, a picture that is already H.264 is copied sample by sample into a new MP4, with the sound copied too when it is AAC; nothing is decoded, so nothing is lost.',
    'Anything else is decoded and encoded again with WebCodecs. Files that are not MP4 or MOV are read by playing them in the page, which is slower but works for anything the browser can play.',
  ],
  faq: [
    {
      q: 'Why is WebM or MP4 not available for me?',
      a: 'Browsers ship different encoders: some have no VP8 or VP9 encoder, and Firefox on some systems has no H.264 encoder. The tool asks your browser and names what is missing; another browser may have it.',
    },
    {
      q: 'Does converting lose quality?',
      a: 'Not when the picture is copied, which happens for H.264 video going into MP4, as in MOV files from many cameras, and from iPhones set to Most Compatible. Re-encoding uses a bit rate close to the original’s, which loses a little detail.',
    },
    {
      q: 'Which files can I convert?',
      a: 'MP4 and MOV are read directly. WebM, MKV, AVI and others are read by playing them, so they must be files your browser can play, and the conversion runs at about playback speed. Re-encoding needs WebCodecs: current Chrome, Edge and Safari, and Firefox on computers.',
    },
    {
      q: 'How large a video can I use?',
      a: 'Files up to 2 GB. The new file is assembled in your browser’s memory, so on a phone a few hundred megabytes is the safer limit.',
    },
    {
      q: 'Is my video uploaded?',
      a: 'No. Your browser reads and writes it, and nothing leaves your device. Subtitles, chapters and tags such as the recording place are not copied into the new file.',
    },
  ],
  accepts: {
    kinds: ['video/*'],
    maxFiles: 1,
    action: 'Convert format',
    intent: 'convert',
    relevance: 80,
    bestFor: ['video/quicktime', 'video/x-matroska', 'video/x-msvideo'],
  },
  produces: { kinds: ['video/mp4', 'video/webm'] },
  limits: { maxInputBytes: 2 * 1024 * 1024 * 1024, warnBytes: 500 * 1024 * 1024 },
});
