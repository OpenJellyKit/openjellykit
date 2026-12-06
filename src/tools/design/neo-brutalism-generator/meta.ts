import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'neo-brutalism-generator',
  category: 'design',
  title: 'Neo Brutalism Generator',
  description:
    'Generate neo-brutalist buttons, cards, inputs and tags with thick borders, hard shadows and pressed states.',
  intro:
    'Neo-brutalism is the loud, flat style of thick black outlines, bold color and shadows with no blur at all. This tool builds it for four common components: a button, a card, a text input and a tag.\n\nSet the fill, the border and shadow color, the border width, how far the shadow sits, and the corner radius. Choose whether the component lifts on hover and presses into its shadow when clicked. The preview shows every state side by side, and the CSS covers each of them, including a keyboard focus ring for buttons.',
  keywords: [
    'neubrutalism',
    'brutalist design',
    'hard shadow',
    'bold borders',
    'retro ui',
    'flat shadow',
    'pressed button',
    'chunky ui',
  ],
  related: [
    'design/css-button-generator',
    'design/box-shadow-generator',
    'design/neumorphism-generator',
    'design/glassmorphism-generator',
    'design/text-shadow-generator',
  ],
  howItWorks: [
    'Every component gets a solid border and a box-shadow with zero blur, offset to the right and down, which is what makes the shadow look cut from paper.',
    'Pressing moves the component by exactly the shadow offset with a transform and shrinks the shadow to nothing, so it appears to sink into the place its shadow was.',
    'Lifting on hover moves the component two pixels up and left and grows the shadow by the same amount. Inputs rise the same way when they take focus.',
    'Text color is picked for contrast against the fill unless you set it yourself, and buttons keep a solid focus outline for keyboard users.',
  ],
  faq: [
    {
      q: 'Why does the pressed state use transform instead of margins?',
      a: 'A transform moves the element without changing the layout around it, so neighbouring content does not jump when someone clicks. It is also cheaper for the browser to animate.',
    },
    {
      q: 'Does the input lose its focus outline?',
      a: 'No. The CSS adds a lift and a bigger shadow on focus but leaves the browser’s own focus outline alone, so keyboard users can still see where they are.',
    },
    {
      q: 'Can I use the same CSS on links?',
      a: 'Yes. The button rules work on an anchor too. Keep using a real button element for actions and a link for navigation, so assistive technology announces them correctly.',
    },
  ],
  produces: { kinds: ['text/css'] },
});
