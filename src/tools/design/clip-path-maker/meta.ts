import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'clip-path-maker',
  category: 'design',
  title: 'Clip Path Maker',
  description:
    'Shape elements with CSS clip-path polygons, circles, ellipses and insets, previewed on your own image.',
  intro:
    'Choose a shape and watch it cut the preview. Twelve ready polygons are included, from triangles and hexagons to stars, arrows and speech bubbles, or type your own list of points. Circles and ellipses take a radius and a centre; insets take four edges and a corner radius.\n\nPick any photo from your device to preview the cut on real content; it is read in this browser and never uploaded. Copy the clip-path value or a CSS rule, or download the clipped picture as a PNG with a transparent outside.',
  keywords: [
    'clippy',
    'css shapes',
    'polygon',
    'image mask',
    'crop to shape',
    'hexagon image',
    'star shape',
    'basic shape',
    'shape divider',
  ],
  related: [
    'design/css-triangle-generator',
    'design/border-radius-generator',
    'design/css-blob-generator',
    'design/svg-path-editor',
    'image/image-cropper',
  ],
  howItWorks: [
    'Polygon points are percentages of the element’s box, so the shape stretches with the element. Each point is numbered in the preview in the order it is written.',
    'A percentage circle radius is measured, as in CSS, against the box’s diagonal divided by the square root of two, so 50% reaches past the corners of a wide box.',
    'Inset edges that would cross are scaled down in proportion, and the corner radius is limited to half the remaining box, the same way a browser resolves them.',
    'The preview is drawn on a canvas at your image’s size, up to 1200 pixels on the longest side, and the download is that canvas.',
  ],
  faq: [
    {
      q: 'Can I drag the points with the mouse?',
      a: 'Not yet. Choose a ready shape, or pick Custom points and type the coordinates. The numbered markers in the preview show which point is which, so you can adjust one value at a time.',
    },
    {
      q: 'Does clip-path work in every browser?',
      a: 'The polygon, circle, ellipse and inset shapes work unprefixed in all current versions of Chrome, Edge, Firefox and Safari. Very old Safari versions need a -webkit-clip-path copy of the same line.',
    },
    {
      q: 'What size is the downloaded image?',
      a: 'The size of your picture, scaled down if needed so that its longest side is at most 1200 pixels. Turn off the outline and choose Removed for the cut-away area to get a clean cut-out with a transparent outside.',
    },
    {
      q: 'Is my image uploaded?',
      a: 'No. The image is opened and drawn in this browser tab. Nothing is sent anywhere, and it is gone when you close the page.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    minFiles: 1,
    maxFiles: 1,
    action: 'Use as clip-path preview',
    intent: 'create',
    relevance: 5,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['text/css', 'image/png', 'image/webp'] },
  limits: { maxInputBytes: 60 * 1024 * 1024, warnBytes: 25 * 1024 * 1024, maxTextBytes: 4096 },
});
