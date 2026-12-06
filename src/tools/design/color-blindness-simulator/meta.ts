import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'color-blindness-simulator',
  category: 'design',
  title: 'Color Blindness Simulator',
  description:
    'See a palette or an image as it might look with protanopia, deuteranopia, tritanopia or achromatopsia, and find colors that blur together.',
  intro:
    'Type a palette or choose an image, pick a type of color vision deficiency and see the original next to a simulation. A severity slider covers the milder, more common forms as well as complete color blindness.\n\nFor palettes, the tool also lists pairs of colors that are clearly different to typical vision but may be hard to tell apart with the chosen deficiency, which is the usual cause of unreadable charts, maps and status colors. The simulated image can be downloaded as PNG or JPEG.',
  keywords: [
    'colour blindness',
    'color vision deficiency',
    'cvd',
    'daltonism',
    'red green color blind',
    'protanomaly',
    'deuteranomaly',
    'tritanomaly',
    'accessibility',
    'a11y',
    'colorblind',
  ],
  related: [
    'design/contrast-checker',
    'design/palette-generator',
    'design/color-converter',
    'design/random-color-generator',
  ],
  howItWorks: [
    'Each color is converted to linear light and then to the responses of the eye’s three cone types (long, medium and short wavelength), using the matrix from Viénot, Brettel and Mollon (1999).',
    'For a missing cone type, its response is rebuilt from the other two so that white and one anchor color (blue for red and green deficiencies, red for blue ones) stay the same, which is how dichromats are known to see those colors.',
    'Severity below 100% blends the original with the full simulation. This is a common approximation of anomalous trichromacy, not a measurement of any one person.',
    'Images are scaled to at most 2048 pixels on the long side and processed in your browser; nothing is uploaded.',
  ],
  faq: [
    {
      q: 'How accurate is the simulation?',
      a: 'It follows a published model that matches how people with dichromacy describe colors, and it is good for spotting problems. Real color vision varies from person to person, so treat it as a guide and test with people where it matters.',
    },
    {
      q: 'Which type should I check first?',
      a: 'Deuteranomaly and deuteranopia (green cone) are by far the most common, followed by the protan (red cone) types. Together they affect about 1 in 12 men and 1 in 200 women of Northern European descent. Tritan types and achromatopsia are rare.',
    },
    {
      q: 'Why is my downloaded image smaller than the original?',
      a: 'To keep the page responsive, images are scaled to at most 2048 pixels on the long side before they are simulated, and the download is that size.',
    },
    {
      q: 'How are confusable colors found?',
      a: 'Two palette colors are flagged when they are clearly apart for typical vision but less than 0.06 apart in the OKLab color space once simulated, which is close enough to be mistaken for each other, especially at small sizes.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    minFiles: 1,
    maxFiles: 1,
    action: 'Simulate color blindness',
    intent: 'inspect',
    relevance: 10,
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png', 'image/jpeg'] },
  limits: { maxInputBytes: 60 * 1024 * 1024, warnBytes: 25 * 1024 * 1024, maxTextBytes: 4096 },
});
