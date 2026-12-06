import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'circle-crop',
  category: 'image',
  title: 'Circle Crop',
  description:
    'Crop a photo to a circle with zoom and position sliders and save it as a transparent PNG for a profile picture.',
  intro:
    'Profile pictures on most sites are shown as circles, and a square crop often cuts off a chin or an ear once the corners are rounded away. Choose a photo, zoom in, slide the circle left, right, up or down until the face sits where you want it, and the preview shows exactly what will be saved.\n\nEverything outside the circle is transparent, so the result sits cleanly on any background. Save it at full resolution or at a fixed diameter such as 512 or 256 pixels, with an optional coloured ring around the edge, as PNG or WebP.',
  keywords: [
    'avatar',
    'profile picture',
    'round photo',
    'circular image',
    'pfp',
    'transparent background',
    'crop face',
    'round crop',
    'discord avatar',
    'headshot',
  ],
  related: [
    'image/rounded-corners',
    'image/image-cropper',
    'image/image-resizer',
    'image/batch-image-transform',
    'image/image-to-ico',
  ],
  howItWorks: [
    'Your photo is decoded by the browser the right way up, applying the rotation a phone camera stored.',
    'At 100% zoom the circle is as wide as the shorter side of the photo. Zooming in cuts a smaller square, and the position sliders move it from one edge of the photo to the other, so the circle is always full.',
    'The square is scaled to the chosen diameter and everything outside the circle is made transparent, with smooth edges.',
  ],
  faq: [
    {
      q: 'Can I drag the circle with the mouse?',
      a: 'Not on this page: the circle is placed with the zoom and position sliders, which work the same with a keyboard, mouse or touch, and the preview updates as you move them.',
    },
    {
      q: 'Why can I not save it as JPEG?',
      a: 'JPEG has no transparency, so the corners outside the circle would turn into a solid colour. PNG and WebP keep them transparent.',
    },
    {
      q: 'What diameter should I choose?',
      a: 'Most sites resize what you upload, so 400 or 512 pixels is plenty for a profile picture and keeps the file small. Full resolution keeps every pixel of the area you chose.',
    },
    {
      q: 'Is my photo uploaded?',
      a: 'No. The photo is opened, cropped and saved by your browser on your device.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    maxFiles: 1,
    action: 'Crop to a circle',
    intent: 'edit',
    relevance: 40,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/webp'] },
  limits: { maxInputBytes: 100 * 1024 * 1024, warnBytes: 30 * 1024 * 1024 },
});
