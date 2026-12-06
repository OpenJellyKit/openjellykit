import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'phone-mockup',
  category: 'image',
  title: 'Phone Mockup Generator',
  description:
    'Put an app or mobile website screenshot on a generic smartphone with your choice of body color and drop shadow.',
  intro:
    'Show a mobile design the way people will see it. Choose a phone screenshot and it is placed on the screen of a generic, modern smartphone: thin even bezels, rounded corners, a small front camera and side buttons. Set the body color to match your brand or the real device, adjust the shadow and padding, and save a PNG.\n\nPortrait and landscape screenshots both work; the phone turns to match. The screenshot keeps its own resolution, so it stays sharp on app store pages, slides and landing pages.',
  keywords: [
    'iphone mockup',
    'android mockup',
    'app screenshot',
    'mobile mockup',
    'device frame',
    'smartphone frame',
    'app store screenshot',
    'mobile website preview',
  ],
  faq: [
    {
      q: 'Which phone is it?',
      a: 'None in particular. It is an original, generic design, so you can use it without worrying about a manufacturer’s trademarks, and it fits screenshots of any shape.',
    },
    {
      q: 'Does the camera cover part of my screenshot?',
      a: 'A small round camera is drawn near the top edge of the screen, as on most current phones. Keep important content away from the very top center, or crop your screenshot slightly.',
    },
    {
      q: 'Can I use a landscape screenshot?',
      a: 'Yes. A screenshot wider than it is tall turns the phone sideways, with the camera and buttons moved to match.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    maxFiles: 1,
    action: 'Put on a phone',
    intent: 'create',
    relevance: 15,
    boostWhen: ['screenshot'],
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png'] },
  preset: { of: 'image/browser-mockup', values: { frame: 'phone' } },
});
