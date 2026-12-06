import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'mac-window-frame',
  category: 'image',
  title: 'Mac Window Frame',
  description:
    'Wrap a screenshot in a Mac-style window with red, yellow and green buttons and a centered title, then save it as a PNG.',
  intro:
    'A bare screenshot of an app looks unfinished in a blog post or a pitch deck. Choose one here and it is wrapped in a tidy Mac-style window: a title bar with the familiar red, yellow and green buttons, an optional centered title, rounded corners and a soft drop shadow.\n\nSwitch the title bar between light and dark to match the app, set the padding and background, or turn the background transparent so the window floats on whatever slide or page you place it on. Everything is drawn in your browser at the screenshot’s own resolution.',
  keywords: [
    'macos window',
    'traffic light buttons',
    'title bar',
    'app screenshot',
    'window chrome',
    'screenshot border',
    'pretty screenshot',
    'code screenshot',
  ],
  faq: [
    {
      q: 'Will it look right on a Retina screenshot?',
      a: 'Yes. The title bar and buttons scale with the screenshot’s width, so a 2880-pixel capture gets a bar about three times as tall as a 1000-pixel one, and the proportions stay the same.',
    },
    {
      q: 'Can I leave the title empty?',
      a: 'Yes, and it is empty to begin with. Type a title only if you want one; a title too long for the bar is shortened with an ellipsis.',
    },
    {
      q: 'Is this an official Apple design?',
      a: 'No. It is an original drawing in the general style of a Mac window, made from simple shapes, with no Apple artwork or logos.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    maxFiles: 1,
    action: 'Frame as a Mac window',
    intent: 'create',
    relevance: 20,
    boostWhen: ['screenshot'],
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png'] },
  preset: { of: 'image/browser-mockup', values: { frame: 'mac' } },
});
