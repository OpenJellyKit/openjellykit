import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'color-temperature-converter',
  category: 'design',
  title: 'Color Temperature Converter',
  description:
    'Turn a color temperature in kelvin into the HEX and RGB color of that light, with a strip of common temperatures to compare.',
  intro:
    'Enter a temperature in kelvin, such as 2700 K for a warm household bulb or 6500 K for daylight, and get the sRGB color that light looks like, as HEX and rgb(), with its CIE 1931 chromaticity and its mired value.\n\nChoose Black body for incandescent and fire light, or Daylight to follow the CIE daylight series, on which 6504 K is exactly the white point of sRGB. A strip of familiar temperatures lets you compare and pick one in a tap: handy for photo grading notes, lighting mock-ups, warm and cool UI themes, or matching a scene in an illustration.',
  keywords: [
    'kelvin to rgb',
    'kelvin to hex',
    'white balance',
    'cct',
    'correlated color temperature',
    'black body',
    'planckian locus',
    'warm white',
    'cool white',
    'd65',
    'mired',
    'light color',
  ],
  related: [
    'design/color-converter',
    'design/palette-generator',
    'design/color-gamut-checker',
    'design/contrast-checker',
  ],
  howItWorks: [
    'The temperature is turned into a CIE 1931 chromaticity: for Black body with the Kim et al. cubic-spline fit to the Planckian locus, for Daylight with the CIE formula for the D series of illuminants.',
    'That chromaticity is converted to linear sRGB, scaled so its strongest channel is full, and encoded as ordinary 8-bit sRGB.',
    'Below about 1900 K the light is more saturated than sRGB can hold. The negative channel is then set to zero and the tool says so.',
  ],
  faq: [
    {
      q: 'Why is 6500 K not pure white on the Black body setting?',
      a: 'The sRGB white point, D65, is a daylight color that sits slightly off the black-body curve, on its green side. Switch to Daylight and 6504 K comes out as #ffffff.',
    },
    {
      q: 'What range of temperatures can I enter?',
      a: 'Black body covers 1667 to 25000 K and Daylight 4000 to 25000 K, the ranges the published formulas are defined for. Outside them the tool asks for a temperature in range rather than guessing.',
    },
    {
      q: 'Does a higher temperature mean a brighter light?',
      a: 'No. Temperature sets the tint, from orange to blue. The color shown is scaled to full brightness so tints can be compared; a real lamp’s brightness depends on its power.',
    },
    {
      q: 'Is this exact?',
      a: 'The chromaticity formulas agree with the reference curves to within about 0.001 in x and y, well below what the eye can tell apart in a swatch. Real lamps, especially LEDs, also drift off the curve, so treat the result as the nominal color of that temperature.',
    },
  ],
});
