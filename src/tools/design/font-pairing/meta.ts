import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'font-pairing',
  category: 'design',
  title: 'Font Pairing Tool',
  description:
    'Try heading and body font combinations on an article, a landing page or product cards, using fonts already on your device.',
  intro:
    'Choose a heading font and a body font and see them together on realistic sample layouts: a long-form article, a landing page and a pair of product cards. Change the heading weight to see how much contrast the pairing needs.\n\nThe choices are font stacks built from typefaces that come with Windows, macOS, iOS, Android and Linux, so nothing is downloaded and nothing leaves your device. You can also type the name of any font installed on your computer. The tool tells you which font each stack is actually showing on this device, and gives you the CSS.',
  keywords: [
    'font combinations',
    'typeface pairing',
    'heading font',
    'body font',
    'font stack',
    'web safe fonts',
    'system fonts',
    'typography',
    'serif and sans serif',
  ],
  related: [
    'design/type-scale-generator',
    'design/font-preview',
    'design/responsive-font-calculator',
    'design/css-clamp-generator',
  ],
  howItWorks: [
    'Each choice is a font stack: a list of similar system typefaces ending in a generic family, so the text looks alike on every system and always renders.',
    'The preview applies the heading stack to headings and the body stack to everything else, on the layout you pick.',
    'To report which font is really showing, the tool measures sample text in each named font against the generic fallbacks. A font that measures the same as every fallback is not installed.',
    'A custom name is checked so that only letters, digits, spaces and hyphens reach the CSS.',
  ],
  faq: [
    {
      q: 'Why can’t I choose Google Fonts here?',
      a: 'Loading a web font means fetching it from another server, which this tool never does. Install a font on your computer and type its name under “Another font on this device” to preview it.',
    },
    {
      q: 'Will visitors see the same fonts as I do?',
      a: 'Only if the fonts are installed on their devices too. That is why every stack lists alternatives and ends in a generic family. To guarantee a font, host it with your site using @font-face.',
    },
    {
      q: 'What makes a good pairing?',
      a: 'Clear contrast with a shared sense of proportion. A serif heading over a sans-serif body is the classic choice; two very similar fonts tend to look like a mistake. When in doubt, use one family and vary the weight.',
    },
  ],
});
