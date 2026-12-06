import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'image-viewer',
  category: 'image',
  title: 'Image Viewer',
  description:
    'Open local images to look at them closely: zoom, pan, rotate, flip and step through a whole folder with the keyboard.',
  intro:
    'A quick, private way to look through pictures on your device. Open one image, many, or a whole folder, and move through them in name order with the arrow keys. Zoom from 5% to 3200%, see the actual pixels of an icon with sharp pixel display, drag or use Shift and the arrows to move around a large photo, and turn or mirror a picture to see it the right way up.\n\nThe viewer shows each image’s size in pixels, its real format (read from the file, not its name) and its file size. Photos are shown upright using their camera orientation. Only the picture on screen is held in memory, so long folders stay quick. Nothing is uploaded or changed.',
  keywords: [
    'photo viewer',
    'view pictures',
    'open image',
    'zoom image',
    'rotate photo',
    'browse folder',
    'slideshow',
    'pixel art viewer',
    'heic viewer',
    'picture preview',
  ],
  related: [
    'image/image-dimensions',
    'image/image-rotator',
    'image/image-flipper',
    'image/image-converter',
    'image/image-resizer',
  ],
  howItWorks: [
    'The images you choose stay on your device. They are listed in natural name order, so photo 2 comes before photo 10.',
    'Only the image on screen is opened, recognised from its first bytes and decoded by your browser upright, with the camera’s rotation applied. Moving on releases it.',
    'Rotating and flipping redraw the picture; zooming only changes how large it is shown, so the pixels are never resampled and saved. Nothing is written back to your files.',
  ],
  faq: [
    {
      q: 'Which formats can it open?',
      a: 'JPEG, PNG, WebP, GIF, BMP, ICO, SVG and HEIC everywhere, AVIF in current browsers, and TIFF in Safari only. A file this browser cannot open is named with its format instead of being shown blank.',
    },
    {
      q: 'Does rotating save the image?',
      a: 'No. The viewer never changes your files. To save a turned or mirrored copy, use the image rotator or image flipper.',
    },
    {
      q: 'Can I open a whole folder?',
      a: 'Yes, with “Open a folder” in Chrome, Edge, Firefox and Safari on a computer; files that are not images are skipped. On phones and tablets, select several images instead. Up to 2,000 images at a time.',
    },
    {
      q: 'Do animated GIFs play?',
      a: 'No. The first frame is shown, with a note that the image is animated.',
    },
    {
      q: 'How large can an image be?',
      a: 'Files up to 200 MB, and pictures up to what your browser can draw: about 100 megapixels on a computer and about 16.7 megapixels on an iPhone or iPad.',
    },
  ],
  accepts: {
    kinds: ['image:raster', 'image/svg+xml'],
    action: 'View',
    intent: 'inspect',
    relevance: 40,
    demoteWhen: ['undecodable'],
    prefersMany: true,
  },
  limits: { maxInputBytes: 200 * 1024 * 1024, maxFiles: 2000 },
});
