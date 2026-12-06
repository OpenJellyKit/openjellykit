import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'browser-mockup',
  category: 'image',
  title: 'Browser Mockup Generator',
  description:
    'Place a screenshot inside a drawn browser window with an address bar, in a light or dark theme, and save it as a PNG.',
  intro:
    'Choose a screenshot of a website or web app and it appears inside a clean browser window: three window dots, back, forward and reload buttons, and an address bar showing whatever address you type. Pick a light or dark toolbar, a drop shadow, padding and a background color, or a transparent background for slides and docs.\n\nThe screenshot keeps its full resolution and the frame scales with it, so a Retina capture gets a crisp, proportionate toolbar. The same tool also draws Mac and Windows style windows, a phone and a laptop: switch the frame at the top of the controls.',
  keywords: [
    'website mockup',
    'screenshot frame',
    'browser frame',
    'chrome window',
    'address bar',
    'web app screenshot',
    'portfolio image',
    'landing page preview',
    'device frame',
  ],
  related: [
    'image/screenshot-studio',
    'image/mac-window-frame',
    'image/windows-window-frame',
    'image/phone-mockup',
    'image/laptop-mockup',
    'image/image-compressor',
  ],
  howItWorks: [
    'Your screenshot is decoded by the browser and drawn at its own size; the window chrome is drawn around it as vector shapes and system-font text, scaled to the screenshot’s width.',
    'Long addresses and titles are shortened with an ellipsis to fit the bar, without cutting an emoji or accented letter in half.',
    'If the framed picture would be larger than this browser can draw (about 16.7 megapixels on iPhones, 100 elsewhere), everything is scaled down together.',
    'Everything happens on your device. The screenshot is never uploaded.',
  ],
  faq: [
    {
      q: 'Does the frame copy a real browser’s design?',
      a: 'No. The window is an original, generic design drawn from simple shapes, with no browser logo or brand artwork, so you can use the result anywhere.',
    },
    {
      q: 'Why is a sample page shown before I choose a screenshot?',
      a: 'So you can set up the frame first. The sample is a wordless placeholder; it is replaced by your screenshot as soon as you choose one.',
    },
    {
      q: 'Can I get a transparent background?',
      a: 'Yes. Turn on Transparent background and the PNG keeps transparent corners and a soft shadow, ready to drop onto a slide or a web page.',
    },
    {
      q: 'Is there a size limit?',
      a: 'Screenshots up to 50 MB are accepted. Very large captures are scaled down only if the framed result would pass what this browser can draw.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    maxFiles: 1,
    action: 'Put in a browser frame',
    intent: 'create',
    relevance: 20,
    boostWhen: ['screenshot'],
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png'] },
  limits: { maxInputBytes: 50 * 1024 * 1024, warnBytes: 20 * 1024 * 1024 },
});
