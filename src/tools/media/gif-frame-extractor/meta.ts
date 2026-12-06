import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'gif-frame-extractor',
  category: 'media',
  title: 'GIF Frame Extractor',
  description:
    'Split an animated GIF into its frames and save each one as a PNG, with every frame’s delay in its name and a timing list.',
  intro:
    'Pull every frame out of an animated GIF, or just a range of them, to edit one, reuse it as a still, or rebuild the animation elsewhere. Each frame is saved as a lossless PNG named with its number and how long it shows, and an optional CSV lists every delay with the total length.\n\nMost GIFs store only the part of the picture that changes from one frame to the next. This tool rebuilds each frame the way a browser shows it, so you get whole pictures; switch to the frame’s own pixels to get the raw pieces instead. The GIF is decoded by this page’s own code, so every browser gives the same frames.',
  keywords: [
    'split gif',
    'gif to png',
    'gif frames',
    'extract frames',
    'gif splitter',
    'explode gif',
    'gif to images',
    'frame delay',
    'animated gif',
  ],
  related: [
    'media/images-to-gif',
    'media/video-to-gif',
    'image/gif-maker',
    'image/gif-to-png',
    'media/video-frame-extractor',
    'files/zip-maker',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The file’s blocks are read to find the size, the loop count and each frame’s placement, delay, transparency and disposal method.',
    'Each frame is decompressed (GIF uses LZW) in the background, interlaced rows are put back in order, and it is drawn over what the frame before it left, after that frame is cleared or restored as its disposal method asks.',
    'Every finished picture is saved as a PNG. Several files are offered as one ZIP, with a folder per GIF.',
  ],
  faq: [
    {
      q: 'Why do my frames look cut up or mostly empty?',
      a: 'You chose the frame’s own pixels. Many GIFs store only what changed since the last frame, with the rest transparent. Choose the whole picture to get each frame as it appears when the GIF plays.',
    },
    {
      q: 'What do the numbers in the file names mean?',
      a: 'frame-007-120ms.png is the seventh frame, shown for 120 milliseconds as stored in the file. Browsers show any delay under 20 ms for 100 ms; the CSV lists both values.',
    },
    {
      q: 'Is there a size limit?',
      a: 'Each GIF can be up to 100 MB and 4096 × 4096 pixels, and up to 5,000 frames are read. Very long, large GIFs may ask you to extract a shorter range at a time.',
    },
    {
      q: 'What happens with a damaged GIF?',
      a: 'The frames before the damage are extracted, including the part of a frame that arrived, and the file list says it is damaged. A file with no readable frame is refused with a message.',
    },
    {
      q: 'Does it work with animated WebP or PNG?',
      a: 'No, only GIF. Other animated formats are read differently.',
    },
  ],
  accepts: {
    kinds: ['image/gif'],
    action: 'Extract frames',
    intent: 'extract',
    relevance: 45,
    bestFor: ['image/gif'],
    boostWhen: ['animated'],
    demoteWhen: ['static'],
  },
  produces: { kinds: ['image/png', 'text/csv'] },
  limits: { maxInputBytes: 100 * 1024 * 1024, maxFiles: 50, maxTotalBytes: 500 * 1024 * 1024 },
});
