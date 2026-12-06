import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'image-compressor',
  category: 'image',
  title: 'Image Compressor & Converter',
  description:
    'Shrink image file sizes and convert between JPEG, PNG and WebP, with a quality level, an optional size cap and the size before and after.',
  intro:
    'Make images lighter for websites, email and uploads, or change them to a different format. Pick an output format and a quality level, optionally cap the longest side, and see each file’s real size before and after.\n\nWebP usually makes smaller files than JPEG at the same visual quality, and every current browser can display it. Only the formats your browser can save are offered: Safari, for one, cannot save WebP.',
  keywords: [
    'compress image',
    'compress photo',
    'reduce image size',
    'image optimizer',
    'convert image',
    'png to jpg',
    'jpg to png',
    'jpg to webp',
    'png to webp',
    'webp to jpg',
    'shrink photo',
    'smaller file size',
    'picture',
  ],
  related: [
    'image/image-resizer',
    'social/social-image-resizer',
    'files/zip-maker',
    'pdf/pdf-to-images',
  ],
  howItWorks: [
    'Each image is decoded in your browser and, if you set a maximum size, scaled down so its longest side fits.',
    'It is then re-encoded in the chosen format. For JPEG and WebP the quality slider trades file size against fine detail.',
    'The list shows each original and new size, so you can raise or lower quality and run it again until the balance is right.',
  ],
  faq: [
    {
      q: 'What quality setting should I use?',
      a: 'For photographs, 75 to 85 is hard to tell apart from the original at normal viewing sizes. Go lower for thumbnails, higher for images that will be edited again.',
    },
    {
      q: 'Why did my PNG get bigger?',
      a: 'PNG is lossless, so re-saving cannot discard detail, and a file that was already well optimised may grow slightly. Convert photos to WebP or JPEG instead; keep PNG for logos, screenshots and graphics with transparency.',
    },
    {
      q: 'Which format should I choose?',
      a: 'Same as original, the default, gives back a JPEG for a JPEG and a PNG for a PNG. A HEIC or TIFF photo, which no browser can save, comes back as a JPEG, and the file list says so. Choose WebP for the web in most cases, where your browser can save it, JPEG when a system only accepts JPEG, and PNG when you need exact pixels or transparency in a format everything understands.',
    },
    {
      q: 'Why is the same quality setting a different size in another browser?',
      a: 'Each browser has its own encoders, and they read the quality number differently: Safari, for example, keeps more detail in a JPEG at the same setting, so its files are larger. No size or saving is guaranteed. The list shows each result’s real size, and if a file came out larger than the original, keep the original or lower the quality.',
    },
    {
      q: 'Can it compress animated GIFs?',
      a: 'No. An animated GIF, WebP, PNG or AVIF comes out as a still picture of its first frame, and the file list marks such a file as animated as soon as you add it. The new size shown for it is the size of that one frame, not of a smaller animation.',
    },
  ],
  accepts: {
    kinds: ['image/*'],
    action: 'Compress',
    intent: 'compress',
    relevance: 92,
    boostWhen: ['large'],
    demoteWhen: ['undecodable'],
    prefersMany: true,
  },
  produces: { kinds: ['image/webp', 'image/jpeg', 'image/png'] },
  limits: { maxInputBytes: 200 * 1024 * 1024, maxFiles: 300, warnBytes: 50 * 1024 * 1024 },
});
