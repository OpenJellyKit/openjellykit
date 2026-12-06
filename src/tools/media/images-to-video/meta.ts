import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'images-to-video',
  category: 'media',
  title: 'Images to Video Slideshow Maker',
  description:
    'Turn photos into an MP4 or WebM slideshow with your timing, cross-fades or slides, and optional music looped or cut to fit.',
  intro:
    'Drop your pictures, put them in order with the arrows or by file name, and choose how long each one stays on screen and how it gives way to the next: a cut, a cross-fade, a fade through the background colour, or a slide. Pictures can be shown whole on a background colour or fill the frame, at 1920 × 1080, 1280 × 720, portrait 1080 × 1920 or square 1080 × 1080.\n\nAdd a music file and it is looped or played once to the length of the slideshow, with a fade-out where it is cut. The video is encoded by your browser, frame by frame; the pictures and music never leave your device.',
  keywords: [
    'photo slideshow',
    'pictures to mp4',
    'slideshow with music',
    'photo montage',
    'jpg to video',
    'make video from photos',
    'cross fade',
    'instagram reel from photos',
    'webm slideshow',
    'still images to movie',
  ],
  related: [
    'media/audiogram-video-maker',
    'media/images-to-gif',
    'media/video-converter',
    'media/compress-video',
    'media/trim-video',
    'media/audio-trimmer',
  ],
  howItWorks: [
    'Each frame is drawn on a canvas at the size you chose: the picture on show, and during a transition the next one, faded or slid in over the last part of the earlier picture’s time.',
    'Pictures are decoded one or two at a time, turned the way their camera recorded (EXIF orientation), scaled once to the frame and let go, so a long slideshow does not fill the memory.',
    'Frames are encoded faster than real time with your browser’s WebCodecs encoder: H.264 in MP4, or VP9 (VP8 where VP9 is missing) in WebM, with a keyframe every two seconds.',
    'Music is decoded, looped or cut to exactly the slideshow’s length so sound and picture end together, faded out over two seconds where it is cut, and encoded as AAC in MP4 or Opus in WebM.',
  ],
  faq: [
    {
      q: 'Why does it say it cannot encode sound for an MP4 file?',
      a: 'An MP4 needs AAC sound, and not every browser has an AAC encoder that a page can use; the tool asks yours when you open it. Choose WebM to keep the music, or remove the music to make a silent MP4. The tool says so before it starts and never drops the sound without asking.',
    },
    {
      q: 'Which browsers can make the video?',
      a: 'The tool asks your browser what it can encode when you open it. Where it has a video encoder a page can use (WebCodecs), the video is encoded faster than it plays. Where it has none but can record a canvas, the slideshow is recorded as it plays, which takes as long as the video lasts. Where it has neither, the tool says so before any work starts.',
    },
    {
      q: 'How many pictures and how long a video can I make?',
      a: 'Up to 200 pictures, each up to 150 MB, music up to 15 minutes long, and a slideshow of up to 10 minutes. The finished video is held in your browser’s memory until you save it, and a render that grows past 1 GB is stopped, so on a phone a few minutes at 1080p is the comfortable size.',
    },
    {
      q: 'Will my phone photos come out sideways?',
      a: 'No: pictures are turned the way the camera recorded them, from the orientation stored in the photo, before they are fitted to the frame.',
    },
    {
      q: 'Are my photos uploaded?',
      a: 'No. The pictures and the music are read and encoded by your own browser, and the video is made on your device.',
    },
  ],
  accepts: {
    kinds: ['image:raster', 'audio/*'],
    minFiles: 1,
    action: 'Make a slideshow video',
    intent: 'create',
    relevance: 45,
    mixedKinds: true,
    mustInclude: ['image:raster'],
    prefersMany: true,
  },
  produces: { kinds: ['video/mp4', 'video/webm'] },
  limits: {
    maxFiles: 201,
    maxInputBytes: 150 * 1024 * 1024,
    maxTotalBytes: 2 * 1024 * 1024 * 1024,
    warnBytes: 60 * 1024 * 1024,
  },
});
