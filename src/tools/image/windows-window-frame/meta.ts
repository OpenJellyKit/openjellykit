import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'windows-window-frame',
  category: 'image',
  title: 'Windows Window Frame',
  description:
    'Add a Windows-style title bar with minimize, maximize and close buttons around a screenshot, in light or dark.',
  intro:
    'Documentation and support articles read better when a screenshot looks like the window it came from. Choose a capture and this tool draws a Windows-style frame around it: a title bar with your title on the left, the minimize, maximize and close buttons on the right, and gently rounded corners.\n\nPick the light or dark title bar to match the app, add a shadow and some padding, and save a PNG with a colored or transparent background. The frame is an original drawing, scaled to the screenshot’s resolution.',
  keywords: [
    'windows 11 window',
    'caption buttons',
    'title bar',
    'desktop app screenshot',
    'window chrome',
    'dark mode window',
    'screenshot border',
    'software documentation',
  ],
  faq: [
    {
      q: 'Where does the title go?',
      a: 'At the left of the title bar, as in most Windows apps. Leave it empty for a bar with only the three buttons; a long title is shortened with an ellipsis before it reaches them.',
    },
    {
      q: 'My screenshot already includes the title bar. Should I use this?',
      a: 'Crop the original bar off first, or you will get two. This tool adds a bar above whatever image you give it.',
    },
    {
      q: 'Is the frame a copy of Microsoft’s artwork?',
      a: 'No. It is drawn here from plain shapes and the system font, in the general style of a Windows window, with no logos or icons from Microsoft.',
    },
  ],
  accepts: {
    kinds: ['image:raster'],
    maxFiles: 1,
    action: 'Add a Windows frame',
    intent: 'create',
    relevance: 15,
    boostWhen: ['screenshot'],
    demoteWhen: ['undecodable'],
  },
  produces: { kinds: ['image/png'] },
  preset: { of: 'image/browser-mockup', values: { frame: 'windows' } },
});
