import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'image-cropper',
  category: 'image',
  title: 'Crop Image',
  description:
    'Crop a picture by dragging a box over it, free or locked to 1:1, 4:3, 16:9 and more, with exact pixel fields, rotate, flip and PNG, JPEG or WebP output.',
  intro:
    'Open a picture and a box marks the part to keep. Drag inside it to move it, pull a corner or a side to resize it, or drag across the dimmed area to draw a new one. Lock the box to 1:1, 4:3, 3:2, 16:9, 4:5 or 9:16 and it holds that shape while you resize, with one button to turn a landscape shape into a portrait one. Thin lines split the box into thirds to help you place a subject.\n\nFor exact work, type the position and size in pixels, or focus the box and nudge it with the arrow keys. Rotate the picture by quarter turns or mirror it first if it is the wrong way round. The size of the result is shown as you go, and the crop is saved pixel for pixel, in the picture’s own format or as PNG, JPEG or WebP.',
  keywords: [
    'image cropper',
    'photo cropper',
    'crop photo',
    'crop picture',
    'trim image',
    'cut out part of a photo',
    'crop to square',
    'crop to 16:9',
    'crop screenshot',
    'crop heic',
    'aspect ratio crop',
    'free crop',
    'rule of thirds',
    'crop jpg',
    'crop png',
  ],
  related: [
    'image/batch-crop-to-ratio',
    'image/image-resizer',
    'image/circle-crop',
    'image/image-rotator',
    'image/make-image-square',
    'image/image-compressor',
    'image/rounded-corners',
  ],
  howItWorks: [
    'The picture is decoded in your browser, the right way up according to the rotation a camera stored. HEIC and HEIF photos open in every browser, through a decoder that is fetched from this site the first time one is opened.',
    'The box is kept in whole pixels of the picture, not of the screen, so what you drag, what the number fields say and what is saved are the same four numbers. It cannot leave the picture or shrink below one pixel.',
    'A locked ratio is held to the nearest pixel: one side is exact and the other is rounded, so a 16:9 crop of a 4000 px wide photo is 4000 × 2250.',
    'On saving, only the chosen part is cut from the original pixels, turned or mirrored if you asked for that, and encoded. Nothing is scaled, and PNG output is exactly the pixels you selected.',
  ],
  faq: [
    {
      q: 'Does cropping lower the quality of my picture?',
      a: 'The pixels you keep are not resized. Saved as PNG they are identical to the original. JPEG and WebP compress the picture again when they are written, so those start at quality 92, which is hard to tell from the source; raise it if you plan to edit the file again.',
    },
    {
      q: 'How do I crop to an exact size in pixels?',
      a: 'Type the width and height into the fields beside the picture, then drag the box or type X and Y to place it. With a ratio locked, typing one side sets the other. To end up at a size different from the area you chose, crop first and then resize the result.',
    },
    {
      q: 'Can I use it without a mouse?',
      a: 'Yes. Tab to the crop area and use the arrow keys to move it one pixel at a time, or ten with Shift. Hold Alt with an arrow key to resize it instead. Every control beside the picture is an ordinary button or field, and on a touch screen the corners and sides have large handles.',
    },
    {
      q: 'Which formats can I open, and how large?',
      a: 'PNG, JPEG, WebP, GIF, BMP, SVG, AVIF, HEIC and HEIF, plus TIFF where the browser reads it, up to 100 MB. An animated picture is cropped as its first frame only. Formats the browser cannot write, such as HEIC and GIF, are saved as PNG unless you choose another.',
    },
    {
      q: 'Why was my crop of a very large photo saved smaller?',
      a: 'Some phones cannot draw more than about 16.7 million pixels in one piece. On such a device a larger crop is saved as large as it can draw, with a note saying so before you save. Selecting a smaller area, or using a computer, keeps every pixel.',
    },
    {
      q: 'Is my picture uploaded anywhere?',
      a: 'No. It is opened, cropped and saved by your browser on your own device, and it is gone from memory when you close the tab.',
    },
  ],
  accepts: {
    kinds: ['image/*'],
    maxFiles: 1,
    action: 'Crop',
    intent: 'edit',
    relevance: 80,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/jpeg', 'image/webp'] },
  limits: { maxInputBytes: 100 * 1024 * 1024, warnBytes: 30 * 1024 * 1024 },
});
