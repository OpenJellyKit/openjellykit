import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'image-to-svg-tracer',
  category: 'image',
  title: 'Image to SVG Vectorizer',
  description:
    'Trace a PNG, JPG, WebP, GIF or HEIC logo, icon or drawing into clean, scalable SVG paths in color, grayscale or black and white, right on your device.',
  intro:
    'Drop in a logo, an icon, a sketch or a flat illustration and it is redrawn as vector shapes: an SVG that stays sharp at any size, opens in any design program and can be recolored, edited or cut. Trace in color with 2 to 16 colors, in shades of gray, or as pure black and white with a threshold you set, which suits line art, stamps and signatures. Curves are smoothed while real corners stay sharp, small specks are cleaned away, and the background can be dropped so the artwork sits on transparency.\n\nThe preview compares the trace with the original under a divider you can drag, shows the two side by side, or draws the bare outlines of every path. Copy the SVG code or download the file when it looks right. A sample emblem is traced when the page opens, so you can try every setting first. Tracing suits artwork with flat areas of color; a photograph becomes a poster-like drawing, not a copy.',
  keywords: [
    'png to svg',
    'jpg to svg',
    'jpeg to svg',
    'webp to svg',
    'vectorize image',
    'vectorise',
    'vectorizer',
    'trace image to svg',
    'image tracer',
    'image trace',
    'raster to vector',
    'bitmap to vector',
    'convert logo to svg',
    'logo to vector',
    'autotrace',
    'line art to svg',
    'signature to svg',
    'svg converter',
    'picture to svg',
    'make svg from image',
  ],
  related: [
    'design/svg-optimizer',
    'design/svg-to-png',
    'design/svg-viewer',
    'image/posterize-image',
    'image/remove-solid-background',
    'image/palette-from-image',
    'design/svg-to-react-component',
    'image/image-converter',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'The picture is decoded by your browser and redrawn with its longer side at 1,536 pixels (a tiny picture, at four times its size). Enlarging a small logo helps: its soft edges show where the outline really runs between the pixels.',
    'Every pixel is given one of a few colors. The colors are found in the flat areas of the picture, so the blended pixels along an edge do not become outlines of their own, and blobs smaller than the Despeckle setting are merged into their surroundings.',
    'The borders between colors are followed exactly along the pixel grid, holes included, and cut where three colors meet. Each piece of border is simplified once and used by both shapes beside it, so neighbors stay flush.',
    'Pixel staircases are straightened and cubic curves are fitted between corners, through the middle of the pixel jitter. A bend that turns sharply within a few pixels stays a corner, and a tip the pixels blunted is put back where its sides meet.',
    'The result is plain SVG: one group per color, one path per shape, a hole written with the even-odd fill rule, coordinates to one decimal place. All of it is computed on your device, in a background thread.',
  ],
  faq: [
    {
      q: 'Which pictures trace well?',
      a: 'Artwork made of flat areas with clear edges: logos, icons, line art, stamps, signatures, cartoons and flat illustrations. A photograph has millions of colors and soft transitions, so it comes out as a poster-like drawing with many small shapes and a large file. For a photo, a JPEG or WebP is the better format.',
    },
    {
      q: 'Is this the same as saving a PNG inside an SVG file?',
      a: 'No. Some converters only wrap the pixels in an SVG, which stays blurry when enlarged. Here the picture is redrawn as paths: real vector shapes that scale without limit and can be edited point by point.',
    },
    {
      q: 'How do I get a transparent background?',
      a: 'Turn on Remove background. The color that covers most of the edge of the picture is left out everywhere it appears, so the page shows through. In Black & white mode only the ink is drawn, so the background is always transparent.',
    },
    {
      q: 'Why do shapes have a thin outline in their own color?',
      a: 'Where two colored shapes meet exactly, screens show a hairline of whatever is behind them. A one-unit outline in the shape’s own color closes that seam. It is added only when the drawing has more than one color, and you can remove the stroke attributes in any editor.',
    },
    {
      q: 'How large a picture can I trace?',
      a: 'Files up to 50 MB. Every picture is traced with its longer side at 1,536 pixels, so a larger one is scaled down first, which keeps the paths clean and the file small. The SVG is given the original width and height, and being vector, it enlarges without loss.',
    },
    {
      q: 'Is my picture uploaded?',
      a: 'No. Decoding, tracing and writing the SVG all happen in your browser. The page makes no network request with your picture, and it is gone from memory when you close the tab.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    maxFiles: 1,
    action: 'Trace to SVG',
    intent: 'convert',
    relevance: 35,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/svg+xml'] },
  limits: { maxInputBytes: 50 * 1024 * 1024, warnBytes: 20 * 1024 * 1024 },
});
