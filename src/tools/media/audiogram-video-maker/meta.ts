import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'audiogram-video-maker',
  category: 'media',
  title: 'Audiogram Video Maker with Waveform and Captions',
  description:
    'Turn an audio clip into a shareable video with a moving waveform drawn from the sound, a cover image, a title and timed captions.',
  intro:
    'Sound alone does not play in a social feed, so podcasters and musicians post a short video of it instead. Drop a clip of up to five minutes, add a cover image if you like, and type a title and a caption that stay on screen. Paste SRT or WebVTT subtitles to show each line while it is spoken.\n\nThe waveform is measured from your clip, so it rises and falls with what is heard: the whole clip with the played part lit up, or a moving window centred on the moment. Pick the colours and a square, portrait or landscape size, check a frame in the preview, and make an MP4 or WebM in your browser. Nothing is uploaded.',
  keywords: [
    'podcast video',
    'audio to video',
    'sound wave video',
    'music visualizer',
    'mp3 to mp4',
    'podcast clip for social media',
    'srt captions',
    'webvtt',
    'instagram audio post',
    'audio waveform animation',
    'waveform video',
  ],
  related: [
    'media/images-to-video',
    'media/audio-waveform-image',
    'media/audio-trimmer',
    'media/audio-fade',
    'media/normalize-audio',
    'media/compress-video',
  ],
  howItWorks: [
    'The clip is decoded by your browser and its loudness measured thirty times a second; the bars of the waveform are drawn from those measurements, so they match what is heard.',
    'Each frame is drawn on a canvas: the cover (cropped square from its middle), the title and caption, the timed caption whose time range covers that moment, the waveform with the position reached, and the elapsed time.',
    'Frames are encoded faster than real time with your browser’s WebCodecs encoder (H.264 in MP4, VP9 or VP8 in WebM), and the clip is encoded as AAC in MP4 or Opus in WebM, cut to the same length so sound and picture end together.',
    'Timed captions are read from SRT or WebVTT: numbers, cue names, styling tags and WebVTT notes are skipped, and a line that cannot be read is named in the message.',
  ],
  faq: [
    {
      q: 'Why does it say it cannot encode sound for an MP4 file?',
      a: 'MP4 sound is AAC, and not every browser has an AAC encoder that a page can use; the tool asks yours when you open it. Choose WebM there: it keeps the sound as Opus. The tool says so before it starts, because a video of a sound clip without its sound would be no use.',
    },
    {
      q: 'How long can the clip be?',
      a: 'Up to five minutes and 200 MB. The decoded sound and the finished video are held in your browser’s memory, which a phone has least of; social posts are usually under a minute anyway.',
    },
    {
      q: 'How do I add captions that follow the speech?',
      a: 'Paste the contents of an SRT or WebVTT subtitle file into Timed captions. Each caption appears for its time range, up to two lines, above the waveform; overlapping captions are shown together. The title and caption fields stay on screen all the way through.',
    },
    {
      q: 'Which browsers can make the video?',
      a: 'The tool asks your browser what it can encode when you open it. Where it has a video encoder a page can use (WebCodecs), the video is encoded faster than the clip plays. Where it can only record a canvas, the video is recorded as it plays, which takes as long as the clip. Where it has neither, the tool says so before any work starts.',
    },
    {
      q: 'Is my audio uploaded?',
      a: 'No. The clip and the cover are read, drawn and encoded by your own browser, and the video is made on your device.',
    },
  ],
  accepts: {
    kinds: ['audio/*', 'image:raster'],
    minFiles: 1,
    maxFiles: 2,
    action: 'Make an audiogram video',
    intent: 'create',
    relevance: 40,
    mixedKinds: true,
    mustInclude: ['audio/*'],
  },
  produces: { kinds: ['video/mp4', 'video/webm'] },
  limits: { maxInputBytes: 200 * 1024 * 1024, warnBytes: 60 * 1024 * 1024 },
});
