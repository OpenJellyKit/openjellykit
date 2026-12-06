import { defineTool } from '@/lib/tool';

export default defineTool({
  slug: 'glassmorphism-generator',
  category: 'design',
  title: 'Glassmorphism Generator',
  description:
    'Create frosted-glass card CSS with backdrop blur, saturation, tint, a light edge and a soft shadow, including the prefixed property some browsers need.',
  intro:
    'Glassmorphism is a translucent panel that blurs whatever sits behind it, like frosted glass over a colorful scene. Adjust the blur, how much the backdrop is saturated, the tint and its opacity, a thin light edge and a shadow, and watch a card over colorful shapes update as you go.\n\nThe CSS includes the -webkit- prefixed backdrop-filter that Safari still needs, and a fallback for browsers that cannot blur, which makes the tint more opaque so text on the card stays readable.',
  keywords: [
    'frosted glass',
    'glass effect',
    'glass card',
    'backdrop filter',
    'backdrop blur',
    'translucent panel',
    'blur background css',
    'acrylic effect',
  ],
  related: [
    'design/neumorphism-generator',
    'design/box-shadow-generator',
    'design/css-gradient-generator',
    'design/background-generator',
    'design/neo-brutalism-generator',
  ],
  howItWorks: [
    'The glass is a semi-transparent background color plus backdrop-filter, which blurs and saturates the pixels behind the element before its own background is painted on top.',
    'Both backdrop-filter and -webkit-backdrop-filter are written with the same value, because Safari still expects the prefixed name. Filters that would do nothing are left out.',
    'An @supports block raises the tint to at least 80% opacity in browsers without backdrop-filter, so the card does not become a nearly clear box over busy content.',
    'The backdrop colors only change the preview scene. They are not part of the copied CSS.',
  ],
  faq: [
    {
      q: 'Why can I not see any blur?',
      a: 'The blur only shows where something sits behind the element. Over a plain color there is nothing to blur. Put the card over an image, a gradient or other content. If your browser cannot draw backdrop-filter at all, the tool says so under the preview.',
    },
    {
      q: 'Is backdrop-filter expensive?',
      a: 'It costs more than a plain background because the browser re-blurs the area behind the element whenever it changes. A few cards are fine; avoid it on large areas that scroll over moving content on low-end phones.',
    },
    {
      q: 'Will text on the glass be accessible?',
      a: 'That depends on what is behind it, which the CSS cannot know. Check contrast against the busiest part of your backdrop, and raise the tint opacity or the blur if text is hard to read.',
    },
  ],
  produces: { kinds: ['text/css'] },
});
