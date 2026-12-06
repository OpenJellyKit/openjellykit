import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'image-color-blindness-preview',
  category: 'image',
  title: 'Image Color Blindness Preview',
  description:
    'See a photo, chart or screenshot as people with protanopia, deuteranopia, tritanopia and achromatopsia see it, side by side.',
  intro:
    'Check a chart, map, infographic or interface screenshot for colors that people with color vision deficiency cannot tell apart. Choose an image and it appears four times, once for each main type, with the original beside them, so a red and green that merge into one brown are obvious at a glance.\n\nLower the severity to see the milder and more common forms (protanomaly, deuteranomaly, tritanomaly). The labelled sheet can be downloaded as PNG or JPG to share with a designer or attach to an accessibility review.',
  keywords: [
    'colorblind simulator',
    'colour blindness',
    'protanopia',
    'deuteranopia',
    'tritanopia',
    'achromatopsia',
    'cvd',
    'accessibility check',
    'red green',
    'daltonism',
  ],
  related: [
    'design/color-blindness-simulator',
    'design/contrast-checker',
    'image/dominant-color-extractor',
    'image/image-converter',
  ],
  flags: { needsWorker: true },
  howItWorks: [
    'Your browser decodes the image, and a copy is scaled down if needed so its longer side is at most 480, 720 or 1024 pixels, depending on the size you choose.',
    'Each pixel is converted to linear light and then to the responses of the three cone types, following Viénot, Brettel and Mollon (1999). For each deficiency the missing cone is rebuilt from the other two, and the result is converted back to sRGB.',
    'Achromatopsia is shown as relative luminance, a grey image. Severities below 100% blend the normal and the simulated result, which approximates the milder forms.',
    'The simulation runs in a background worker, and the views are drawn onto one sheet that you can download.',
  ],
  faq: [
    {
      q: 'How accurate is the simulation?',
      a: 'It uses a well established model for complete dichromacy, which is a good guide for spotting colors that become confusable. Real vision varies from person to person, and the milder forms are approximated by blending, so treat it as a design check, not a diagnosis.',
    },
    {
      q: 'Which type should I care about most?',
      a: 'Red-green deficiencies (the protan and deutan types) are by far the most common, affecting roughly 1 in 12 men and 1 in 200 women of northern European ancestry. Tritan types and achromatopsia are rare.',
    },
    {
      q: 'Is the downloaded image full size?',
      a: 'No. Each view is at most 1024 pixels on its longer side, which keeps the sheet small enough for any browser to draw, including on iPhone. That is plenty to judge whether colors can be told apart.',
    },
    {
      q: 'Why does the original look slightly different from my file?',
      a: 'Only if it was resized: each view is scaled down to the size chosen. Colors are not changed in the original view.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    minFiles: 1,
    maxFiles: 1,
    action: 'Simulate color blindness',
    intent: 'inspect',
    relevance: 15,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/jpeg'] },
  limits: { maxInputBytes: 100 * 1024 * 1024, warnBytes: 30 * 1024 * 1024 },
});
