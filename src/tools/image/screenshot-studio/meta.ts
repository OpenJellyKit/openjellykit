import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'screenshot-studio',
  category: 'image',
  title: 'Screenshot Studio',
  description:
    'Set a screenshot on a gradient with padding, rounded corners and a soft shadow, blur private details, add arrows and numbered steps, and save it.',
  intro:
    'Drop in a screenshot, or paste one straight from the clipboard, and it lands on a backdrop with room around it, rounded corners and a soft shadow: ready for a changelog, a help article, a slide or a post. Pick a gradient from the gallery or mix your own, use one flat color, or keep the background transparent. Set the canvas to 16:9, 4:3, 1:1, 4:5 or 9:16, and add a plain light or dark window bar if the capture has none.\n\nThen mark it up. Blur, pixelate or cover an address or a key, draw a rounded box around what matters, point at it with an arrow, and number the steps of a walkthrough. Marks can be moved, resized, recolored and undone. The picture is saved at the screenshot’s own resolution or at twice that, as PNG, WebP or JPEG, and a sample is on the stage from the start so you can try all of it first.',
  keywords: [
    'screenshot beautifier',
    'screenshot editor',
    'screenshot background',
    'gradient background for screenshot',
    'annotate screenshot',
    'blur part of a screenshot',
    'pixelate text in image',
    'redact screenshot',
    'add arrow to screenshot',
    'numbered steps on image',
    'screenshot with shadow',
    'rounded corners screenshot',
    'screenshot padding',
    'product screenshot',
    'documentation screenshot',
    'social media screenshot',
  ],
  related: [
    'image/browser-mockup',
    'image/image-cropper',
    'image/image-compressor',
    'image/add-text-to-image',
    'image/image-resizer',
    'image/add-background-to-image',
  ],
  howItWorks: [
    'The screenshot is decoded by your browser and, at 1×, placed without resizing: the backdrop, the padding and the frame are built around its own pixels, so text in it stays as sharp as it was captured.',
    'Marks are kept in pixels of the screenshot, not of the screen. The preview and the saved file are drawn by the same code from the same numbers, so what you place is what you get, at 1× and at 2×.',
    'A hidden area is made from the screenshot itself: its pixels are averaged into coarse squares, or replaced by a solid block. Only the result is saved; the original pixels under it are not in the file.',
    'The window bar, arrows, boxes and badges are drawn as shapes sized to the capture, so a large Retina screenshot gets proportionally larger marks.',
    'Everything happens on your device. The screenshot is not uploaded, and it is gone from memory when you close the tab.',
  ],
  faq: [
    {
      q: 'Is blurring enough to hide a password or a key?',
      a: 'For anything that must stay secret, choose Solid. Pixels and Blur hide text from a reader, but a determined person can sometimes work short text back out of a pixelated or blurred patch. A solid block leaves nothing to work from, and in every style the original pixels are left out of the saved file.',
    },
    {
      q: 'Will my screenshot lose quality?',
      a: 'No. At 1× the screenshot is placed pixel for pixel, and PNG saves it without loss. 2× doubles the whole picture, which keeps the backdrop, shadow and marks crisp on large slides. JPEG and WebP compress when they are written, so they start at quality 92.',
    },
    {
      q: 'Can I get a transparent background?',
      a: 'Yes. Set the background to None and save as PNG or WebP: the rounded corners and the shadow keep their transparency, ready to sit on a page or a slide of any color. JPEG has no transparency, so it is given a white background.',
    },
    {
      q: 'Can I use it without a mouse?',
      a: 'Yes. Choose a tool with Enter or Space and a mark is placed in the middle of the screenshot with the focus on it. The arrow keys move it one pixel at a time, or ten with Shift; Alt with an arrow key resizes it, and Delete removes it. On a touch screen the handles are large enough for a finger.',
    },
    {
      q: 'Which files can I open, and how large?',
      a: 'PNG, JPEG, WebP, GIF, BMP, AVIF, HEIC and HEIF, up to 50 MB; an animated picture is used as its first frame. If the finished picture would be larger than this browser can draw (about 16.7 megapixels on iPhones), it is scaled down and a note says so before you save.',
    },
    {
      q: 'Does the window bar copy a real operating system?',
      a: 'No. It is a plain bar with three neutral dots and a blank pill, drawn from simple shapes. It carries no logo, no brand colors and no system artwork, so the result can be used anywhere.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    maxFiles: 1,
    action: 'Present a screenshot',
    intent: 'create',
    relevance: 35,
    boostWhen: ['screenshot'],
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/webp', 'image/jpeg'] },
  limits: { maxInputBytes: 50 * 1024 * 1024, warnBytes: 20 * 1024 * 1024 },
});
